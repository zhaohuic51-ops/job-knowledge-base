import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getModelConfig, OpenAIChatLLM } from "@/lib/llm";
import {
  clearEmbeddingUnavailable,
  getEmbeddingConfig,
  isEmbeddingConfigured,
  isEmbeddingUnavailable,
  markEmbeddingUnavailable,
} from "@/lib/embeddings";
import {
  buildAnswerContext,
  buildLibraryContexts,
  buildRetrievalBriefs,
  buildRetrievalSummaries,
  classifyQuestionMode,
  DEEP_READ_TOP_N,
  filterRelevantIds,
  needsLLMQuestionClassification,
  qualifiedJobName,
  retrieveByEmbeddings,
  RETRIEVAL_TOP_N,
} from "@/lib/library-retrieval";
import type { ChatMessage } from "@/lib/prompts";
import { recordUsage } from "@/lib/usage";
import {
  buildCompactConversation,
  buildRetrievalText,
  hasExplicitRetrievalSubject,
  isFragmentQuestion,
  resolveFragmentQuestion,
} from "@/lib/chat-memory";
import {
  buildAggregatedCompletenessReport,
  buildCompletenessReport,
  buildJobInventory,
} from "@/lib/knowledge-summary";
import {
  buildFieldSummary,
  detectFieldFilterMode,
  extractFieldKeys,
} from "@/lib/field-summary";
import { buildDutySummary } from "@/lib/duty-summary";
import {
  ensureSourceLine,
  stripInvalidSources,
} from "@/lib/source-check";
import { sanitizeAnswer } from "@/lib/sanitize-answer";
import {
  extractAnswerCheckKeywords,
  missingQuestionNumbers,
  needsAnswerRecheck,
} from "@/lib/answer-check";
import {
  formatQuestionList,
  needsQuestionSplit,
  parseQuestionList,
} from "@/lib/question-split";
import { findExplicitContextIds } from "@/lib/entity-resolution";
import { requireAccount } from "@/lib/auth";
import { classifyConnectionError } from "@/lib/settings";
import {
  extractPeopleFromContexts,
  extractPersonSnippets,
  extractStructuredEntityMap,
  findStructuredEntityHits,
  idsContainingPeople,
  peopleMentionedInSearch,
} from "@/lib/entity-search";

export const runtime = "nodejs";

function cleanJson(content: string): string {
  return content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    question?: string;
    history?: Array<{ role: "user" | "assistant"; content: string }>;
    snapshots?: Record<string, Record<string, unknown>>;
  };
  const question = body.question?.trim();
  if (!question) {
    return Response.json({ error: "question is required" }, { status: 400 });
  }
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;

  const db = getDb();
  const config = getModelConfig(db, auth.account.id);
  if (!config.apiKey) {
    return Response.json(
      { error: "请先在设置页配置模型 Key" },
      { status: 400 },
    );
  }
  const llm = new OpenAIChatLLM(config);
  llm.resetUsage();
  let questionList = [question];
  if (needsQuestionSplit(question)) {
    try {
      const splitRaw = await llm.streamText({
        model: config.model,
        messages: [
          {
            role: "system",
            content:
              '你是问题拆解助手。判断用户是否在一个消息里问了多个独立问题。只输出 JSON：{"questions":["..."]}。如果是一个问题（包括比较、并列、列举），原样返回。',
          },
          { role: "user", content: `用户问题：${question}` },
        ],
      });
      questionList = parseQuestionList(splitRaw, question);
    } catch {
      questionList = [question];
    }
  }
  const displayQuestion = resolveFragmentQuestion(
    question,
    body.history ?? [],
  );
  const maps = db
    .listMaps(auth.account.id)
    .filter((map) => !map.job_name.includes("E2E"));

  const contexts = buildLibraryContexts(maps, body.snapshots, db);
  const summaries = buildRetrievalSummaries(contexts);
  let questionMode = classifyQuestionMode(question);
  if (needsLLMQuestionClassification(question)) {
    try {
      const classification = await llm.streamText({
        model: config.model,
        messages: [
          {
            role: "system",
            content:
              '你是问题意图判断器。只输出 JSON：{"mode":"broad"|"focused"}。broad 表示问题需要覆盖多个岗位（列举、对比、汇总、分类、筛选）；focused 表示针对特定岗位或具体细节。',
          },
          { role: "user", content: question },
        ],
      });
      const parsed = JSON.parse(cleanJson(classification)) as {
        mode?: unknown;
      };
      if (parsed.mode === "broad" || parsed.mode === "focused") {
        questionMode = parsed.mode;
      }
    } catch {
      questionMode = classifyQuestionMode(question);
    }
  }
  const wantsCompleteness =
    /完善|待确认|待完善|补全|补充|缺失|不完整|空|完整|齐全|填/.test(question);
  const showInventory =
    questionMode === "broad" ||
    /几个|多少个|一共|总数|岗位清单|有哪些|所有|全部/.test(question);
  const isGlobalCompleteness =
    wantsCompleteness &&
    (questionMode === "broad" ||
      /哪些|所有|全部|岗位里有哪些|清单/.test(question));
  const jobInventory = showInventory ? buildJobInventory(contexts) : "";

  let selectedIds: string[] = [];
  let vectorAttempted = false;
  const embeddingConfig = getEmbeddingConfig(db, auth.account.id);
  if (isEmbeddingConfigured(embeddingConfig) && !isEmbeddingUnavailable(db)) {
    vectorAttempted = true;
    try {
      const retrieval = await retrieveByEmbeddings({
        db,
        contexts,
        snapshots: body.snapshots,
        question,
        config: embeddingConfig,
      });
      selectedIds = filterRelevantIds(
        question,
        retrieval.ids,
        retrieval.scores,
        undefined,
        questionMode,
      );
      clearEmbeddingUnavailable(db);
    } catch {
      selectedIds = [];
      markEmbeddingUnavailable(db, 10);
    }
  }

  if (!selectedIds.length && !vectorAttempted) {
  try {
    const retrieval = await llm.streamText({
      model: config.model,
      messages: [
        {
          role: "system",
          content:
            "你是岗位知识库的检索助手。根据用户问题，从岗位速览中选出最相关的岗位。只输出 JSON：{\"mapIds\":[\"...\"]}，最多 5 个；都不相关则输出空数组。不要解释。",
        },
        {
          role: "user",
          content: `用户问题：${question}\n\n岗位速览：\n${summaries.join("\n\n---\n\n")}`,
        },
      ],
    });
    const parsed = JSON.parse(cleanJson(retrieval)) as {
      mapIds?: unknown;
    };
    if (Array.isArray(parsed.mapIds)) {
      const known = new Set(contexts.map((item) => item.id));
      selectedIds = parsed.mapIds
        .filter((id): id is string => typeof id === "string" && known.has(id))
        .slice(0, 5);
    }
  } catch {
    selectedIds = [];
  }
  }

  if (!selectedIds.length && !vectorAttempted) {
    selectedIds = contexts.slice(0, 5).map((item) => item.id);
  }

  const knownPeople = extractPeopleFromContexts(contexts);
  const structuredMap = extractStructuredEntityMap(contexts);
  const retrievalText = buildRetrievalText(question, body.history ?? [], {
    names: contexts.map((item) => item.name),
    people: knownPeople,
    entities: [...structuredMap.keys()],
  });
  const rawTokens =
    retrievalText.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const searchText = retrievalText;
  const keywordMatchIds = contexts
    .filter((item) => {
      const haystack = `${item.name}\n${item.markdown}`.toLowerCase();
      return (
        rawTokens.some((token) => haystack.includes(token)) ||
        (item.name.length > 0 &&
          searchText.toLowerCase().includes(item.name.toLowerCase())) ||
        searchText
          .split(/\s+/)
          .some((token) => token.length > 1 && haystack.includes(token.toLowerCase()))
      );
    })
    .map((item) => item.id);
  const mentionedPeople = peopleMentionedInSearch(searchText, knownPeople);
  const personIds = idsContainingPeople(contexts, mentionedPeople);
  const personSnippets = extractPersonSnippets(contexts, mentionedPeople);
  const unknownPerson =
    /[\u4e00-\u9fff]{2,6}的(汇报关系|汇报对象|信息|情况|职责|背景)/.test(
      retrievalText,
    ) && mentionedPeople.length === 0;
  const structuredHits = findStructuredEntityHits(
    contexts,
    searchText,
    structuredMap,
  );
  const entityIds = [
    ...new Set([...personIds, ...structuredHits.ids]),
  ];
  const entitySnippets = [
    ...personSnippets,
    ...structuredHits.snippets,
  ];
  const keywordIds = [...new Set([...entityIds, ...keywordMatchIds])];
  const keywordSet = new Set(keywordIds);
  const unionIds = [...new Set([...keywordIds, ...selectedIds])];
  selectedIds = [
    ...keywordIds.filter((id) => unionIds.includes(id)),
    ...unionIds.filter((id) => !keywordSet.has(id)),
  ].slice(0, RETRIEVAL_TOP_N + 10);

  const selected = contexts.filter((item) => selectedIds.includes(item.id));
  const briefs = buildRetrievalBriefs(selected);
  const explicitIds = findExplicitContextIds(displayQuestion, contexts);
  const namedContexts = explicitIds.length
    ? contexts.filter((item) => explicitIds.includes(item.id))
    : selected.slice(0, 2);
  const namedMode =
    explicitIds.length >= 1 &&
    (questionMode === "broad" ||
      /区别|对比|比较|差异|分别|职责|工作内容|更|哪个更|谁更/.test(question));
  const answerSelectedIds = namedMode ? explicitIds : selectedIds;
  const answerBriefs = namedMode
    ? buildRetrievalBriefs(namedContexts)
    : briefs;
  const reportIds = wantsCompleteness
    ? [...new Set([...explicitIds, ...selectedIds])]
    : selectedIds;
  const reportContexts = reportIds.length
    ? contexts.filter((item) => reportIds.includes(item.id))
    : contexts;
  const fieldContexts =
    explicitIds.length > 0
      ? namedContexts
      : isGlobalCompleteness
        ? contexts
        : selected;
  const fieldKeys = extractFieldKeys(question);
  const fieldSummary =
    fieldKeys.length > 0 &&
    (questionMode === "broad" || explicitIds.length > 0)
      ? fieldKeys
          .map((fieldKey) =>
            buildFieldSummary(
              fieldContexts,
              fieldKey,
              detectFieldFilterMode(question),
            ),
          )
          .join("\n\n")
      : "";
  const dutyQuestion =
    /职责|工作内容|日常|分别.*都|干什么/.test(question) &&
    (questionMode === "broad" ||
      explicitIds.length > 0 ||
      /所有|全部|分别/.test(displayQuestion));
  const dutyContexts = dutyQuestion
    ? explicitIds.length > 0
      ? namedContexts
      : questionMode === "broad" ||
          /所有|全部|分别/.test(displayQuestion)
        ? contexts
        : selected
    : [];
  const dutySummary = dutyQuestion
    ? buildDutySummary(
        dutyContexts.length ? dutyContexts : contexts,
        detectFieldFilterMode(question),
      )
    : "";
  const completenessReport = wantsCompleteness
    ? isGlobalCompleteness
      ? buildAggregatedCompletenessReport(contexts)
      : buildCompletenessReport(reportContexts)
    : "";
  const focusedOriginal = wantsCompleteness && !isGlobalCompleteness
    ? buildAnswerContext({
        contexts,
        selectedIds: reportIds,
        question,
        briefs: buildRetrievalBriefs(reportContexts),
        deepReadTopN: Math.min(reportContexts.length, 3),
        mode: "focused",
      })
    : "";
  const summaryParts = [dutySummary, fieldSummary].filter(Boolean);
  const context = summaryParts.length
    ? summaryParts.join("\n\n")
    : wantsCompleteness
        ? isGlobalCompleteness
          ? completenessReport
          : `${completenessReport}\n\n相关岗位原文：\n${focusedOriginal}`
        : buildAnswerContext({
            contexts,
            selectedIds: answerSelectedIds,
            question,
            briefs: answerBriefs,
            deepReadTopN: namedMode
              ? namedContexts.length
              : DEEP_READ_TOP_N,
            mode: namedMode ? "focused" : questionMode,
          }).slice(0, 30_000);
  const allowedContexts = dutySummary
    ? dutyContexts
    : fieldSummary
      ? fieldContexts
      : namedMode
        ? namedContexts
        : selected;
  const needsIndustryReference =
    !dutyQuestion &&
    /区别|对比|差异|发展|职业|上下游|协作|岗位是什么|做什么|定位|全景|链路|相邻|一般|行业|前景|晋升/.test(
      question,
    );
  const referenceContexts = needsIndustryReference
    ? explicitIds.length
      ? namedContexts
      : isGlobalCompleteness
        ? contexts
        : reportContexts.length
          ? reportContexts
          : selected
    : [];
  const referenceBlock = referenceContexts.length
    ? `\n\n[行业通用参考，非公司确认信息]\n${referenceContexts
        .slice(0, 3)
        .filter((item) => item.referenceMarkdown)
        .map(
          (item) =>
            `### 岗位：${qualifiedJobName(item)}\n${item.referenceMarkdown}`,
        )
        .join("\n\n")}`
    : "";

  const modelBrand = config.model.startsWith("doubao") ? "豆包" : "DeepSeek";
  const entityBlock = entitySnippets.length && !fieldSummary
    ? `\n\n实体检索结果：\n${entitySnippets.join("\n")}`
    : "";
  const unknownPersonBlock = unknownPerson
    ? "\n\n注意：当前问题提到的人名在岗位库中没有匹配，禁止用其他岗位或人员的回答替代；应回答“岗位库中未找到该人员的信息”。"
    : "";
  const cccIdentityQuestion =
    /ccc\s*(?:是谁|是啥|是什么人|是干什么的|是做什么的|谁做的|谁制作的)|谁\s*是\s*ccc|制作者\s*是谁/.test(
      question,
    );
  const makerBlock = cccIdentityQuestion
    ? "\n\n注意：ccc 是岗位知识库的制作者。用户问“ccc 是谁/做什么”时，先直接回答这一身份；如果岗位库中也提到 ccc，可一并按第 8 条汇总相关岗位原文关系。不要先说岗位库未找到。"
    : "";
  const knownPersonBlock =
    personIds.length > 0
      ? `\n\n注意：当前问题提到的人员（${mentionedPeople.join("、")}）已在岗位库中找到匹配；请汇总所有相关岗位的原文关系，不要回答“未找到”。`
      : "";
  const followUpNeedsMemory =
    isFragmentQuestion(question) ||
    !hasExplicitRetrievalSubject(question, {
      names: contexts.map((item) => item.name),
      people: knownPeople,
      entities: [...structuredMap.keys()],
    });
  const compactHistory = followUpNeedsMemory
    ? buildCompactConversation(
        body.history ?? [],
        3,
        120,
        contexts.map((item) => item.name),
      )
    : "";
  const memoryBlock = compactHistory
    ? `\n\n[对话记忆，仅用于理解指代，不要重复回答]\n${compactHistory}`
    : "";
  const inventoryBlock = jobInventory ? `\n\n${jobInventory}` : "";
  const questionBlock =
    questionList.length > 1
      ? `问题清单：\n${formatQuestionList(questionList)}`
      : `用户问题：${displayQuestion}`;
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "你是岗位智能小百科，由 ccc 制作，掌握岗位知识库内容。回答用户问题：\n" +
        `1. 被明确问到你是谁/谁制作/ccc 是谁/谁是 ccc 时，直接回答 ccc 是岗位知识库的制作者；被问到接入模型时，回答当前模型（${modelBrand}，${config.model}）。任何其他情况都不得主动提及制作人或模型，包括问候、自我介绍、功能介绍。\n` +
        "2. 基于岗位库内容回答；确实引用时末尾写“信息来源：岗位名称”。同名岗位先说明公司/部门以区分，不把 A 岗位信息串到 B 岗位。\n" +
        "3. 岗位库没有的内容（数字、人员、公司历史、薪资排序、主观体验等）不要编造；库外问题可以基于通用常识给出有内容回答，但薪资高低、人员信息、公司内部情况未记录时直接说未记录，不得用常识推断。\n" +
        "4. 用自然口语回答，不输出 Markdown 标题或加粗，不照搬“待确认/（补充）”占位符。\n" +
        "5. 生成 JD 或匹配候选人时只基于库内信息，不自行添加要求，不凭感觉下结论。\n" +
        "6. 如果岗位库中已有明确记载（例如“公司为不同地区提供客户名单”），直接肯定回答并引用来源岗位，不要因为另一个岗位未记载而把结论说含糊。\n" +
        "7. 当用户用“他/她/它/这个人”等代词，或当前问题是不完整片段（如“的岗位职责”）时，根据最近对话补全对象后直接回答，不要反问；如果岗位库中有该对象的信息，汇总这些信息回答。\n" +
        "8. 当用户问某人（如 ccc、大B）时，把岗位库中所有提到该人的岗位和原文关系汇总出来，用“岗位名：原文关系”列出（例如“原神代肝：大B再向ccc汇报”）；只能引用原文，禁止编造该人在岗位中承担什么职责。\n" +
        "9. 只回答当前问题，当前问题在消息最后一行；对话记忆仅用于理解指代，不得重复展开上一轮已经回答过的内容。\n" +
        "10. 岗位清单和待完善报告是系统统计的权威数据；回答岗位数量、岗位列表、完善情况时直接引用，不要自行点数或脑补被截断的内容。\n" +
        "11. 如果消息里提供“问题清单”，必须逐条编号回答，格式为“1. … 2. …”，不得遗漏；单问题不需要编号。\n" +
        "12. §3/§4/§5 是公司事实来源，回答公司信息、汇报关系、业务场景、薪资、筛选标准时只能使用这里；§1/§2 仅作为行业通用参考，回答时必须标注“行业通用说明，非公司确认信息”，不得用来回答公司具体情况。\n" +
        "13. 问岗位职责时只使用 §4 JD 中的职责内容；某岗位未记录职责时写“未记录职责，待完善”，不得用岗位名称、原始材料或行业常识凑数。\n" +
        "14. 不要自行判断人员不存在；只有消息中出现“岗位库中未找到该人员的信息”提示时才这样回答。若问题里的人名出现在上下文或记忆里，按第 8 条汇总相关岗位和原文关系。\n" +
        "15. 主观推荐（如哪个岗位适合什么人）只能基于 §3/§4/§5 的事实推断，并说明这是基于库内信息的推断；不得用行业常识、岗位名称或历史对话编造。\n" +
        "16. 当用户问岗位数量或岗位列表时，直接使用岗位清单回答，不要反问“你想了解哪些岗位”，也不要继续追问。",
    },
    {
      role: "user",
      content: `${entityBlock}${memoryBlock}${inventoryBlock}${unknownPersonBlock}${knownPersonBlock}${makerBlock}\n\n以下为岗位知识库可参考内容：\n${context || "（当前问题未匹配到岗位库内容）"}${referenceBlock}\n\n${questionBlock}`,
    },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
        );
      };
      try {
        let answer = "";
        let recheckMessages: ChatMessage[] = messages;
        const names = contexts.map((item) => item.name);
        for (let attempt = 0; attempt < 3; attempt += 1) {
          answer = "";
          await llm.streamText({
            model: config.model,
            messages: recheckMessages,
            onText: (delta) => {
              answer += delta;
              send({ type: "delta", content: delta });
            },
          });
          const keywords = extractAnswerCheckKeywords(
            question,
            retrievalText,
            names,
          );
          const missing = missingQuestionNumbers(questionList, answer);
          const needsRecheck =
            needsAnswerRecheck({ answer, keywords, context }) ||
            missing.length > 0;
          if (
            attempt < 2 &&
            needsRecheck
          ) {
            send({ type: "reset" });
            const instructions: string[] = [];
            if (missing.length) {
              instructions.push(
                `上一次回答没有按编号回答。请严格按以下格式逐条回答，不要添加开头语或总结：\n${missing.map((number) => `${number}. ${questionList[number - 1]}`).join("\n")}`,
              );
            }
            if (needsAnswerRecheck({ answer, keywords, context })) {
              instructions.push(
                `请重新检查岗位上下文中关于（${keywords.join("、")}）的内容，直接给出准确回答。`,
              );
            }
            instructions.push(
              "不要提到刚才的回答，不要道歉，不要写“你说得对”“不好意思”“我重新梳理”等话，也不要再说没有、未找到或无法回答。",
            );
            recheckMessages = [
              ...recheckMessages,
              { role: "assistant", content: answer },
              {
                role: "user",
                content: instructions.join("\n"),
              },
            ];
            continue;
          }
          break;
        }
        answer = stripInvalidSources(answer, allowedContexts);
        if (dutySummary || fieldSummary) {
          answer = ensureSourceLine(
            answer,
            dutyContexts.length ? dutyContexts : fieldContexts,
          );
        }
        const hasNegativeAnswer = /没有找到|未找到|没有记录|没有资料|没有信息|没有提及|不存在|暂无|没有相关/.test(
          answer,
        );
        const cleanedAnswer = sanitizeAnswer(
          hasNegativeAnswer
            ? answer.replace(/\n*信息来源[:：]?[^\n]*$/i, "").trim()
            : answer,
        );
        recordUsage(db, {
          userId: auth.account.id,
          model: config.model,
          inputTokens: llm.totalUsage.inputTokens,
          outputTokens: llm.totalUsage.outputTokens,
        });
        send({ type: "done", content: cleanedAnswer });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("library-chat model error:", message);
        const status = classifyConnectionError(error);
        const errorMessages: Record<string, string> = {
          invalid_key: "模型 Key 无效，请到设置页检查后重试",
          quota: "模型额度不足或触发限流，请检查 Key 后重试",
          network: "网络异常或模型服务不可用，请稍后重试",
        };
        send({
          type: "error",
          message: errorMessages[status] ?? "AI 请求失败，请稍后重试",
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
