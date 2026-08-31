import type { ChatLLM } from "@/lib/llm";
import {
  ASK_MARKER,
  buildAnswerOptimizationMessages,
  buildBusinessSectionMessages,
  buildDisplayMessages,
  buildExtractMessages,
  buildFollowUpMessages,
  buildGenericSectionMessages,
  buildGroupAnswerOptimizationMessages,
  EXTRACT_MARKER,
  QUESTION_ORDER,
  type ChatMessage,
} from "@/lib/prompts";
import { GraphGenerationError } from "@/lib/generator";
import { auditGeneratedGraph } from "@/lib/audit";
import { parseJobGraphText, type JobGraph } from "@/lib/schema";
import { markInferredCompanyFields } from "@/lib/inference-mark";
import { auditTextCoverage, normalizeAuditText } from "@/lib/audit-text";

export type ExtractedState = Record<string, string>;

const LEDGER_KEY = "__ledger";

export function readLedger(state: ExtractedState): Record<string, string> {
  try {
    const parsed = JSON.parse(state[LEDGER_KEY] ?? "{}") as Record<
      string,
      unknown
    >;
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

export function withLedger(
  state: ExtractedState,
  updates: Record<string, string>,
): ExtractedState {
  const ledger = {
    ...readLedger(state),
    ...Object.fromEntries(
      Object.entries(updates).filter(
        ([key, value]) => key !== LEDGER_KEY && value && value.trim(),
      ),
    ),
  };
  return { ...state, [LEDGER_KEY]: JSON.stringify(ledger) };
}

export function auditLedgerAgainstGraph(
  ledger: Record<string, string>,
  graph: JobGraph,
): { ok: boolean; reasons: string[] } {
  const graphText = normalizeAuditText(
    JSON.stringify({
      meta: graph.meta,
      sections: graph.sections,
    }),
  );
  const reasons: string[] = [];
  for (const [key, value] of Object.entries(ledger)) {
    const normalized = value.trim().toLowerCase();
    if (
      normalized.length < 2 ||
      /^待确认/.test(normalized) ||
      key === LEDGER_KEY
    ) {
      continue;
    }
    const coverage = auditTextCoverage(
      normalizeAuditText(normalized),
      graphText,
    );
    if (coverage < 0.7) {
      reasons.push(`用户已回答的字段 ${key} 未出现在图谱中`);
    }
  }
  return { ok: reasons.length === 0, reasons };
}

export interface ChatTurnInput {
  jobName: string;
  materials: string[];
  answer?: string;
  answerKey?: string;
  answerKeys?: string[];
  finalize?: boolean;
  messages: ChatMessage[];
  llm: ChatLLM;
  model: string;
}

export type ChatTurnResult =
  | {
      action: "ask";
      key: string;
      keys?: string[];
      question: string;
      messages: ChatMessage[];
    }
  | { action: "generate"; content: string; messages: ChatMessage[] };

export function toAskEvent(
  result: Extract<ChatTurnResult, { action: "ask" }>,
) {
  return {
    type: "ask",
    key: result.key,
    ...(result.keys ? { keys: result.keys } : {}),
    question: result.question,
    messages: result.messages,
    displayMessages: buildDisplayMessages(result.messages),
  };
}

export function toDoneEvent(
  result: Extract<ChatTurnResult, { action: "generate" }>,
  conversationId: string,
) {
  return {
    type: "done",
    conversationId,
    content: result.content,
    messages: result.messages,
    displayMessages: buildDisplayMessages(result.messages),
  };
}

export function parseExtraction(content: string): ExtractedState {
  const cleaned = content
    .replace(EXTRACT_MARKER, "")
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    const result: ExtractedState = {};
    if (typeof parsed?.[LEDGER_KEY] === "string") {
      result[LEDGER_KEY] = parsed[LEDGER_KEY];
    }
    for (const key of QUESTION_ORDER.map((q) => q.key)) {
      const value = parsed?.[key];
      if (typeof value === "string" && value) result[key] = value;
    }
    return result;
  } catch {
    const result: ExtractedState = {};
    const ledgerLine = cleaned
      .split("\n")
      .find((line) => line.startsWith(`${LEDGER_KEY}:`));
    if (ledgerLine) {
      result[LEDGER_KEY] = ledgerLine.slice(LEDGER_KEY.length + 1).trim();
    }
    for (const line of cleaned.split("\n")) {
      const [key, ...rest] = line.split(":");
      const value = rest.join(":").trim();
      if (QUESTION_ORDER.some((q) => q.key === key) && value) {
        result[key.trim()] = value;
      }
    }
    return result;
  }
}

export function parseFollowUpAnswer(
  content: string,
): {
  key: string;
  keys?: string[];
  question?: string;
  value?: string;
} | null {
  const cleaned = content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (typeof parsed.key !== "string" || !parsed.key) return null;
    const result: {
      key: string;
      keys?: string[];
      question?: string;
      value?: string;
    } = {
      key: parsed.key,
    };
    if (Array.isArray(parsed.keys)) {
      const keys = parsed.keys.filter(
        (key): key is string => typeof key === "string",
      );
      if (keys.length) result.keys = keys;
    }
    if (typeof parsed.question === "string" && parsed.question) {
      result.question = parsed.question;
    }
    if (typeof parsed.value === "string" && parsed.value) {
      result.value = parsed.value;
    }
    return result.question || result.value ? result : null;
  } catch {
    const keyMatch = cleaned.match(/["']?key["']?\s*[:：]\s*["']?([^"',}\n]+)/i);
    const questionMatch = cleaned.match(
      /["']?question["']?\s*[:：]\s*["']?([^"']+)/i,
    );
    const valueMatch = cleaned.match(
      /["']?value["']?\s*[:：]\s*["']?([^"']+)/i,
    );
    if (keyMatch?.[1] && (questionMatch?.[1] || valueMatch?.[1])) {
      return {
        key: keyMatch[1].trim(),
        ...(questionMatch?.[1] ? { question: questionMatch[1].trim() } : {}),
        ...(valueMatch?.[1] ? { value: valueMatch[1].trim() } : {}),
      };
    }
    return null;
  }
}

export function parseOptimizedAnswer(
  content: string,
): Record<string, string> | null {
  try {
    const parsed = JSON.parse(cleanJsonText(content)) as {
      updates?: Record<string, unknown>;
    };
    if (!parsed.updates || typeof parsed.updates !== "object") return null;
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.updates)) {
      if (typeof value === "string" && value.trim()) {
        result[key] = value.trim();
      }
    }
    return Object.keys(result).length ? result : null;
  } catch {
    return null;
  }
}

export function firstMissing(
  state: ExtractedState,
): { key: string; question: string } | null {
  for (const item of QUESTION_ORDER) {
    if (!state[item.key]) return item;
  }
  return null;
}

export function missingFields(
  state: ExtractedState,
): Array<{ key: string; question: string }> {
  return QUESTION_ORDER.filter((item) => !state[item.key]);
}

export function normalizeAnswer(answer: string): string {
  const trimmed = answer.trim();
  if (/^(跳过|不知道|不确定|没想好|暂无)$/.test(trimmed)) {
    return "待确认";
  }
  return trimmed;
}

function applyConversationAnswers(
  messages: ChatMessage[],
  state: ExtractedState,
): ExtractedState {
  const next = { ...state };
  let pendingKey: string | null = null;
  for (const message of messages) {
    if (message.role === "assistant" && !message.content.includes(EXTRACT_MARKER)) {
      const markerMatch = message.content.match(
        new RegExp(`^${ASK_MARKER}([^\\n]+)\\n`, "m"),
      );
      if (markerMatch?.[1]) {
        pendingKey = markerMatch[1].trim();
      } else {
        const matched = QUESTION_ORDER.find((item) =>
          message.content.includes(item.question),
        );
        if (matched) pendingKey = matched.key;
      }
    } else if (message.role === "user" && pendingKey) {
      next[pendingKey] = normalizeAnswer(message.content);
      pendingKey = null;
    }
  }
  return next;
}

function updateExtractionMessage(
  messages: ChatMessage[],
  state: ExtractedState,
): ChatMessage[] {
  const index = messages.findIndex(
    (message) =>
      message.role === "assistant" &&
      message.content.includes(EXTRACT_MARKER),
  );
  if (index < 0) return messages;
  const next = [...messages];
  next[index] = {
    ...next[index],
    content: `${EXTRACT_MARKER}\n${JSON.stringify(state)}`,
  };
  return next;
}

const MIN_SECTION_FIELDS: Record<string, number> = {
  s1: 5,
  s2: 1,
  s3: 4,
  s4: 2,
  s5: 3,
};

const SECTION_DEFAULTS: Record<
  string,
  { role: string; source: string }
> = {
  s1: { role: "industry", source: "template" },
  s2: { role: "chain", source: "ai_inferred" },
  s3: { role: "company", source: "interview" },
  s4: { role: "screening", source: "mixed" },
  s5: { role: "source_info", source: "user_input" },
  s6: { role: "ai_context", source: "generated" },
};

function cleanJsonText(content: string): string {
  return content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

function parsePartialSections(
  content: string,
  keys: string[],
): Record<string, { role: string; source: string; data: Record<string, unknown> }> | null {
  try {
    const parsed = JSON.parse(cleanJsonText(content)) as {
      sections?: Record<string, unknown>;
    };
    const source = (parsed.sections ?? parsed) as Record<string, unknown>;
    const result: Record<string, { role: string; source: string; data: Record<string, unknown> }> = {};
    for (const key of keys) {
      const section = source[key] as
        | { role?: string; source?: string; data?: Record<string, unknown> }
        | undefined;
      if (!section || typeof section !== "object") return null;
      const defaults = SECTION_DEFAULTS[key];
      result[key] = {
        role: section.role ?? defaults.role,
        source: section.source ?? defaults.source,
        data: section.data ?? {},
      };
    }
    return result;
  } catch {
    return null;
  }
}

function mergeGeneratedSections(
  genericContent: string,
  businessContent: string,
  jobName: string,
  company: string,
  department: string,
): JobGraph | null {
  const generic = parsePartialSections(genericContent, ["s1", "s2"]);
  const business = parsePartialSections(businessContent, ["s3", "s4", "s5"]);
  if (!generic || !business) return null;
  return {
    meta: { jobName, company, department },
    sections: {
      ...generic,
      ...business,
      s6: {
        role: SECTION_DEFAULTS.s6.role,
        source: SECTION_DEFAULTS.s6.source,
        data: {},
      },
    },
  } as JobGraph;
}

function ensureCompanyField(graph: JobGraph, company?: string): JobGraph {
  const data = graph.sections.s3.data;
  const hasCompany = Object.keys(data).some(
    (key) => key.includes("公司名称") || key === "company",
  );
  if (!hasCompany) {
    const value = company?.trim();
    data["公司名称"] = value
      ? { text: value, source: "material" }
      : { text: "待确认", source: "pending" };
  }
  return graph;
}

function isGraphCompleteEnough(graph: ReturnType<typeof parseJobGraphText>): boolean {
  if (!graph) return false;
  return Object.entries(MIN_SECTION_FIELDS).every(
    ([key, min]) =>
      Object.keys(graph.sections[key as keyof typeof graph.sections].data).length >=
      min,
  );
}

export async function runTurn(input: ChatTurnInput): Promise<ChatTurnResult> {
  let messages = [...input.messages];
  let state: ExtractedState = {};

  const extractionMessage = messages.find(
    (m) => m.role === "assistant" && m.content.includes(EXTRACT_MARKER),
  );

  if (extractionMessage) {
    state = parseExtraction(extractionMessage.content);
    state = applyConversationAnswers(messages, state);
  } else {
    const extractMessages = buildExtractMessages(input.jobName, input.materials);
    const content = await input.llm.streamText({
      messages: extractMessages,
      model: input.model,
    });
    state = parseExtraction(content);
    messages = [
      ...extractMessages,
      { role: "assistant", content: `${EXTRACT_MARKER}\n${content}` },
    ];
    state = withLedger(
      state,
      Object.fromEntries(
        Object.entries(state).filter(([key]) => key !== LEDGER_KEY),
      ),
    );
  }

  if (input.answer && (input.answerKey || input.answerKeys?.length)) {
    const keys = input.answerKeys?.length
      ? input.answerKeys
      : input.answerKey
        ? [input.answerKey]
        : [];
    const normalizedAnswer = normalizeAnswer(input.answer);
    if (normalizedAnswer === "待确认") {
      for (const key of keys) {
        state = { ...state, [key]: normalizedAnswer };
      }
    } else if (keys.length > 1) {
      const question = keys
        .map(
          (key) =>
            QUESTION_ORDER.find((item) => item.key === key)?.question ?? "",
        )
        .filter(Boolean)
        .join("；");
      const optimized = await input.llm.streamText({
        messages: buildGroupAnswerOptimizationMessages({
          jobName: input.jobName,
          keys,
          question,
          answer: input.answer,
          materials: input.materials,
        }),
        model: input.model,
      });
      const updates = parseOptimizedAnswer(optimized);
      if (updates) {
        for (const [key, value] of Object.entries(updates)) {
          state = { ...state, [key]: normalizeAnswer(value) };
        }
      }
    } else {
      const answerKey = input.answerKey ?? keys[0];
      const question =
        QUESTION_ORDER.find((item) => item.key === answerKey)?.question ?? "";
      const optimized = await input.llm.streamText({
        messages: buildAnswerOptimizationMessages({
          jobName: input.jobName,
          key: answerKey,
          question,
          answer: input.answer,
          materials: input.materials,
        }),
        model: input.model,
      });
      const updates = parseOptimizedAnswer(optimized);
      if (updates) {
        state = { ...state };
        for (const [key, value] of Object.entries(updates)) {
          state[key] = normalizeAnswer(value);
        }
      } else {
        state = { ...state, [answerKey]: normalizedAnswer };
      }
    }
    state = withLedger(
      state,
      Object.fromEntries(
        Object.entries(state).filter(([key]) => key !== LEDGER_KEY),
      ),
    );
    messages = [...messages, { role: "user", content: input.answer.trim() }];
    messages = updateExtractionMessage(messages, state);
  }

  let missing = missingFields(state);
  if (input.finalize && missing.length > 0) {
    for (const item of missing) {
      state[item.key] = "待确认";
    }
    messages = updateExtractionMessage(messages, state);
    missing = [];
  }
  const attempted = new Set<string>();
  while (missing.length > 0) {
    const followUp = await input.llm.streamText({
      messages: buildFollowUpMessages({
        jobName: input.jobName,
        materials: input.materials,
        state,
        missing,
      }),
      model: input.model,
    });
    const parsed = parseFollowUpAnswer(followUp);
    if (!parsed?.key || attempted.has(parsed.key)) break;
    attempted.add(parsed.key);
    if (state[parsed.key] === "待确认") {
      missing = missingFields(state);
      continue;
    }
    if (parsed.value) {
      state = { ...state, [parsed.key]: normalizeAnswer(parsed.value) };
      messages = updateExtractionMessage(messages, state);
      missing = missingFields(state);
      continue;
    }
    if (parsed.question) {
      const question = parsed.question;
      messages = [
        ...messages,
        {
          role: "assistant",
          content: `${ASK_MARKER}${parsed.key}\n${question}`,
        },
      ];
      return {
        action: "ask",
        key: parsed.key,
        ...(parsed.keys ? { keys: parsed.keys } : {}),
        question,
        messages,
      };
    }
    break;
  }
  if (missing.length > 0) {
    const item = missing[0];
    const question = `${item.question}（如不确定，可点击跳过）`;
    messages = [...messages, { role: "assistant", content: question }];
    return { action: "ask", key: item.key, question, messages };
  }

  const genericMessages = buildGenericSectionMessages(input.jobName);
  const businessMessages = buildBusinessSectionMessages(
    state,
    input.jobName,
    input.materials,
  );
  let content = "";
  let lastError: unknown = null;
  let failureReason: GraphGenerationError["reason"] = "invalid_json";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const genericContent = await input.llm.streamText({
      messages: genericMessages,
      model: input.model,
    });
    const businessContent = await input.llm.streamText({
      messages: businessMessages,
      model: input.model,
    });
    const graph = mergeGeneratedSections(
      genericContent,
      businessContent,
      input.jobName,
      state.company ?? "",
      state.department ?? "",
    );
    const enrichedGraph = graph
      ? ensureCompanyField(graph, state.company)
      : null;
    const finalGraph = enrichedGraph
      ? markInferredCompanyFields(enrichedGraph, [
          ...input.materials,
          ...Object.entries(state)
            .filter(([key]) => key !== LEDGER_KEY)
            .map(([, value]) => value),
        ])
      : null;
    if (finalGraph && isGraphCompleteEnough(finalGraph)) {
      const audit = auditGeneratedGraph(finalGraph, input.materials);
      const ledgerAudit = auditLedgerAgainstGraph(
        readLedger(state),
        finalGraph,
      );
      if (!audit.ok) {
        lastError = new Error(audit.reasons.join("；"));
        failureReason = "audit_failed";
        const auditMessage = `输出未通过真实性校验：${audit.reasons.join("；")}。请严格基于用户材料原样输出 JD，字段值不要使用 true/false，不要编造。请重新生成。`;
        genericMessages.push(
          { role: "assistant", content: genericContent },
          { role: "user", content: auditMessage },
        );
        businessMessages.push(
          { role: "assistant", content: businessContent },
          { role: "user", content: auditMessage },
        );
        continue;
      }
      if (!ledgerAudit.ok) {
        lastError = new Error(ledgerAudit.reasons.join("；"));
        failureReason = "audit_failed";
        const ledgerMessage = `输出未通过信息台账校验：${ledgerAudit.reasons.join("；")}。请把用户回答过的字段内容原样补入图谱，不要遗漏。`;
        businessMessages.push(
          { role: "assistant", content: businessContent },
          { role: "user", content: ledgerMessage },
        );
        continue;
      }
      content = JSON.stringify(finalGraph);
      messages = [
        ...messages,
        { role: "user", content: "请生成完整六大章节图谱。" },
        { role: "assistant", content },
      ];
      return { action: "generate", content, messages };
    }
    lastError = new Error("invalid graph json");
    failureReason = finalGraph ? "missing_fields" : "invalid_json";
    const retryMessage =
      "输出没有通过 JSON 校验：必须包含 meta 和 sections 六大章节；§1 至少 5 个字段，§3 至少 4 个字段，§4 至少 2 个字段，§5 至少 3 个字段，并只输出 JSON。请重新生成。";
    genericMessages.push(
      { role: "assistant", content: genericContent },
      {
        role: "user",
        content: retryMessage,
      },
    );
    businessMessages.push(
      { role: "assistant", content: businessContent },
      {
        role: "user",
        content: retryMessage,
      },
    );
  }
  throw new GraphGenerationError(
    lastError instanceof Error ? lastError.message : "invalid graph",
    failureReason,
  );
}
