import type { JobGraph } from "@/lib/schema";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export const SYSTEM_PROMPT =
  "你是资深招聘需求分析师，负责引导用户澄清岗位需求。" +
  "§1/§2 可以基于岗位名称和行业常识生成；§3/§4 只能使用用户材料和对话回答，不能编造公司内部信息；§5 根据用户材料以及 §3/§4 内容自动生成，不需要用户追问。" +
  "AI 推断内容必须显式标记，缺失内容标记为待确认。" +
  "追问阶段基于已有材料和对话动态生成问题，不重复提问已经明确的信息。";

export const EXTRACT_MARKER = "__EXTRACTED__";
export const ASK_MARKER = "__ASK__";

export const QUESTION_ORDER: Array<{ key: string; question: string }> = [
  { key: "company", question: "公司名称是什么？" },
  { key: "business", question: "公司主营业务是什么？" },
  { key: "department", question: "这个岗位归属哪个部门？" },
  { key: "reportingLine", question: "直属上级是谁，再往上汇报给谁？" },
  { key: "teamSize", question: "团队规模是多少？" },
  { key: "teamComposition", question: "团队组成是怎样的？" },
  { key: "managementStyle", question: "团队管理风格是怎样的？" },
  { key: "businessScenario", question: "当前业务场景和核心方向是什么？" },
  { key: "whyHire", question: "为什么招这个岗位？" },
  { key: "pain", question: "当前核心痛点是什么？" },
  { key: "timeAllocation", question: "这个岗位真实的工作时间分配是怎样的？" },
  { key: "challenge", question: "JD 之外的真实挑战有哪些？" },
  { key: "workBaseResources", question: "现有的工作基础与资源环境是怎样的？" },
  { key: "collaboration", question: "最频繁的上下游协作对象是谁？" },
  { key: "screeningHard", question: "筛选硬性指标有哪些？" },
  { key: "screeningSoft", question: "筛选软性素质有哪些？" },
  { key: "screeningExperience", question: "经验要求是什么？" },
  { key: "screeningBonus", question: "加分项有哪些？" },
  { key: "salary", question: "薪资待遇或结算方式具体是什么？" },
  { key: "jdText", question: "原始 JD 全文是什么？请原样提供。" },
];

export const PROGRESS_GROUPS: Array<{
  label: string;
  keys: string[];
}> = [
  {
    label: "§3 公司本岗位详情",
    keys: [
      "company",
      "business",
      "department",
      "reportingLine",
      "teamSize",
      "teamComposition",
      "managementStyle",
      "businessScenario",
      "whyHire",
      "pain",
      "timeAllocation",
      "challenge",
      "workBaseResources",
      "collaboration",
    ],
  },
  {
    label: "§4 简历筛选标准",
    keys: [
      "jdText",
      "screeningHard",
      "screeningSoft",
      "screeningExperience",
      "screeningBonus",
    ],
  },
];

function cleanUserMessage(content: string): string {
  if (content.includes("请从材料中提取以下字段并输出 JSON")) {
    const jobName = content.match(/岗位名称：([^\n]+)/)?.[1]?.trim() ?? "";
    const materialMatch = content.match(
      /用户提供的材料：\n([\s\S]*?)(?:\n\n请从材料中提取以下字段并输出 JSON|$)/,
    );
    const material = (materialMatch?.[1]?.trim() || "暂无材料").replace(
      "暂无材料，请直接通过对话采集。",
      "暂无材料",
    );
    return `岗位名称：${jobName}\n已提供材料：${material}`;
  }
  if (content.includes("请输出六大章节完整 JSON")) {
    return "信息已收集完成，开始生成完整岗位图谱。";
  }
  return content;
}

export function buildDisplayMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages
    .filter((message) => message.role !== "system")
    .filter(
      (message) =>
        !(
          message.role === "assistant" &&
          message.content.includes(EXTRACT_MARKER)
        ),
    )
    .map((message) => {
      if (message.role === "user") {
        return { ...message, content: cleanUserMessage(message.content) };
      }
      if (message.role === "assistant" && message.content.includes(ASK_MARKER)) {
        return {
          ...message,
          content: message.content.replace(/^__ASK__[^\n]*\n?/, ""),
        };
      }
      return message;
    });
}

export function buildExtractMessages(
  jobName: string,
  materials: string[],
): ChatMessage[] {
  const materialText = materials.length
    ? materials.join("\n\n---\n\n")
    : "暂无材料，请直接通过对话采集。";
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${jobName}\n\n用户提供的材料：\n${materialText}\n\n` +
        `请从材料中提取以下字段并输出 JSON：\n` +
        `{"company":"公司名称","business":"主营业务","department":"所属部门","reportingLine":"组织归属与汇报线","teamSize":"团队规模","teamComposition":"团队组成","managementStyle":"团队管理风格","businessScenario":"业务场景","whyHire":"为什么招这个岗位","pain":"核心痛点","timeAllocation":"时间分配","challenge":"岗位挑战","workBaseResources":"现有工作基础与资源环境","collaboration":"上下游协作关系","screeningHard":"筛选硬性指标","screeningSoft":"软性素质","screeningExperience":"经验要求","screeningBonus":"加分项","salary":"薪资待遇或结算方式","infoSource":"信息来源","updateSuggestion":"更新建议","disclaimer":"免责声明","jdText":"原始 JD 全文，必须原样复制"}\n` +
        `材料中已明确出现的字段必须填写，不要因为格式不一致而遗漏；材料未提到的字段输出 null，不要输出“待确认”。company 只写公司名称，不要把主营业务混进去；主营业务单独填 business。jdText 必须完整保留用户提供的原始 JD 原文；如果用户没有提供明确格式的 JD，只给了一段会议转录，jdText 必须输出 null，绝对不要把会议转录当作 JD。字段值必须是有意义的中文文字，禁止输出 true/false；如需表示是否具备，写“是”或“否”。只输出 JSON，不要解释。`,
    },
  ];
}

export function buildFollowUpMessages(input: {
  jobName: string;
  materials: string[];
  state: Record<string, string>;
  missing: Array<{ key: string; question: string }>;
}): ChatMessage[] {
  const materialText = input.materials.length
    ? input.materials.join("\n\n---\n\n")
    : "暂无材料";
  const collected = QUESTION_ORDER.map((item) => {
    const value = input.state[item.key];
    return value
      ? `${item.question}（key: ${item.key}） -> ${value}`
      : `${item.question}（key: ${item.key}） -> 未获取`;
  }).join("\n");
  const missingText = input.missing.length
    ? input.missing.map((item) => `${item.key}：${item.question}`).join("\n")
    : "无";
  const skippedKeys = QUESTION_ORDER.filter(
    (item) => input.state[item.key] === "待确认",
  )
    .map((item) => item.key)
    .join("、");

  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${input.jobName}\n\n` +
        `用户提供的材料：\n${materialText}\n\n` +
        `当前已收集信息：\n${collected}\n\n` +
        `仍缺失字段：\n${missingText}\n\n` +
        `已跳过/待确认字段（绝对不要再次提问）：\n${skippedKeys || "无"}\n\n` +
        `请基于材料和对话判断下一步。追问必须贴合当前岗位，不要生硬套模板，并按以下优先级选择缺失字段：组织归属与汇报关系 > 业务场景 > 岗位价值与痛点 > 现有工作基础与资源环境 > 筛选标准。\n` +
        `如果 company 缺失，必须先问公司，且问题只能是"公司名称是什么？"，不要和主营业务或其他字段合并提问。\n` +
        `1. 如果某些缺失字段其实已经从材料或对话中明确获得，直接返回 JSON {"key":"字段key","value":"已确定的信息"}，不要提问；\n` +
        `2. 如果多个缺失字段紧密相关（例如同一组织/团队维度、同一筛选维度），可以一次返回一组最多 3 个字段的合并追问：{"key":"第一个字段key","keys":["a","b","c"],"question":"合并后的问题"}；否则只针对最需要补全的一个缺失字段，返回 {"key":"字段key","question":"问题"}。\n` +
        `只输出一个 JSON，不要解释。`,
    },
  ];
}

export function buildAnswerOptimizationMessages(input: {
  jobName: string;
  key: string;
  question: string;
  answer: string;
  materials: string[];
}): ChatMessage[] {
  const fieldKeys = QUESTION_ORDER.map(
    (item) => `${item.key}（${item.question}）`,
  ).join("、");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${input.jobName}\n` +
        `用户材料：\n${input.materials.join("\n") || "暂无"}\n\n` +
        `用户正在回答字段：${input.key}\n` +
        `原问题：${input.question}\n` +
        `用户回答：${input.answer}\n\n` +
        `请先理解用户回答的语义，再拆解成规范、完整的字段内容。\n` +
        `可使用的字段 key：${fieldKeys}\n` +
        `规则：\n` +
        `1. 只整理用户已表达的信息，不得编造。\n` +
        `2. 如果回答里同时包含多个字段，例如公司名和主营业务，请拆到对应 key。\n` +
        `3. 如果回答过于口语化，用更完整、专业的表述优化，但不得添加新事实。\n` +
        `4. 输出 JSON：{"updates":{"字段key":"优化后的内容"}}，只输出 JSON。`,
    },
  ];
}

export function buildGroupAnswerOptimizationMessages(input: {
  jobName: string;
  keys: string[];
  question: string;
  answer: string;
  materials: string[];
}): ChatMessage[] {
  const fieldText = input.keys
    .map((key) => {
      const item = QUESTION_ORDER.find((entry) => entry.key === key);
      return item ? `${key}（${item.question}）` : key;
    })
    .join("、");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${input.jobName}\n` +
        `用户材料：\n${input.materials.join("\n") || "暂无"}\n\n` +
        `用户正在回答一组字段：${fieldText}\n` +
        `追问问题：${input.question}\n` +
        `用户回答：${input.answer}\n\n` +
        "请把用户回答拆解到这一组字段中，能确定的字段都填上；只整理用户已表达的信息，不得编造。\n" +
        `输出 JSON：{"updates":{"字段key":"优化后的内容"}}，只输出 JSON。`,
    },
  ];
}

export function buildEditorOptimizeMessages(input: {
  jobName: string;
  fields: Array<{ eid: string; label: string; text: string }>;
}): ChatMessage[] {
  const fields = input.fields
    .map(
      (field) =>
        `- [eid: ${field.eid}] ${field.label}：${field.text || "（空）"}`,
    )
    .join("\n");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${input.jobName}\n\n` +
        `请优化以下岗位图谱内容的表述，使表达更专业、简洁、适合招聘使用。\n` +
        `严格要求：只能基于下方已经提供的业务信息进行措辞优化，不得新增、删除或编造任何业务事实。\n${fields}\n\n` +
        `输出 JSON：{"fields":[{"eid":"输入中的 eid，必须原样保留","text":"优化后的内容"}]}。\n` +
        `必须为输入中的每个 eid 都返回一条优化结果，不能合并、遗漏或改名。只输出 JSON。`,
    },
  ];
}

export function buildGenericSectionMessages(
  jobName: string,
): ChatMessage[] {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${jobName}\n\n` +
        `请只生成 §1 和 §2 的行业通用内容，输出 JSON：\n` +
        `{"s1":{"role":"industry","source":"template","data":{...}},"s2":{"role":"chain","source":"ai_inferred","data":{...}}}\n` +
        `章节要求：\n` +
        `§1.1 岗位定位：核心定位、组织位置、核心价值主张。\n` +
        `§1.2 常规工作内容：固定职责（战略性与项目性）、日常重复性工作（岗位"日常底色"）。\n` +
        `§1.3 上下游协作关系：上游协作方、平级协同方、下游协作方。\n` +
        `§1.4 工具与环境：按岗位类型列出实际使用的工具、平台、设备和协作环境，不要套用数据分析模板。\n` +
        `§1.5 产出物清单：周期性产出、项目性产出。\n` +
        `§2.1 写清该岗位与相邻岗位的区分，以及上下游协作关系。\n` +
        `data 字段名使用中文。只输出 JSON，不要解释。`,
    },
  ];
}

export function buildBusinessSectionMessages(
  state: Record<string, string>,
  jobName: string,
  materials: string[],
): ChatMessage[] {
  const collected = Object.entries(state)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}：${value}`)
    .join("\n");
  const materialText = materials.join("\n\n---\n\n");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${jobName}\n\n` +
        `用户材料：\n【材料开始】\n${materialText}\n【材料结束】\n\n` +
        `已收集业务信息：\n${collected || "暂无"}\n\n` +
        `请只生成 §3、§4、§5 的公司业务内容，输出 JSON：\n` +
        `{"s3":{"role":"company","source":"interview","data":{...}},"s4":{"role":"screening","source":"mixed","data":{...}},"s5":{"role":"source_info","source":"user_input","data":{...}}}\n` +
        `章节要求：\n` +
        `§3 公司本岗位详情必须包含字段：公司名称（只填用户已确认的公司名，未确认写"待确认"）、组织归属与汇报关系、业务场景、岗位价值与痛点、现有工作基础与资源环境。\n` +
        `§3.1 组织归属与汇报关系。\n` +
        `§3.2 业务场景。\n` +
        `§3.3 岗位价值与痛点。\n` +
        `§3.4 现有工作基础与资源环境。\n` +
        `§4.1 岗位 JD（原始要求）：必须原样复制用户提供的原始 JD 文本，不总结、不改写、不删减；如果已收集信息中有 jdText，优先原样使用 jdText；如果用户没有提供原始 JD，只提供了会议转录，必须写"用户未提供原始 JD"，绝对不要把会议转录当作 JD。\n` +
        `§4.2 筛选标准（内部补充），再拆为硬性指标、软性素质、经验要求和加分项。\n` +
        `§5 信息来源与更新说明：根据用户材料以及 §3/§4 中的待确认内容自动生成变体，不固定模板，不要求用户回答；包含信息来源、更新建议、免责声明。\n` +
        `data 字段名使用中文。只输出 JSON，不要解释。`,
    },
  ];
}

export function buildGenerateMessages(
  state: Record<string, string>,
  jobName: string,
  materials: string[],
): ChatMessage[] {
  const collected = Object.entries(state)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}：${value}`)
    .join("\n");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `岗位名称：${jobName}\n` +
        `原始材料：${materials.join("\n") || "无"}\n\n` +
        `已收集信息：\n${collected}\n\n` +
        `请输出六大章节完整 JSON，必须包含 meta 与 sections：\n` +
        `{"meta":{"jobName":"...","company":"...","department":"..."},"sections":{"s1":{"role":"industry","source":"template","data":{}},"s2":{"role":"chain","source":"ai_inferred","data":{}},"s3":{"role":"company","source":"interview","data":{}},"s4":{"role":"screening","source":"mixed","data":{}},"s5":{"role":"source_info","source":"user_input","data":{}},"s6":{"role":"ai_context","source":"generated","data":{}}}}\n` +
        `章节要求：\n` +
        `§1 岗位全景信息（行业通用部分）：必须按以下小节组织，可基于行业常识补充，不要只复述 JD。\n` +
        `§1.1 岗位定位：核心定位、组织位置、核心价值主张。\n` +
        `§1.2 常规工作内容：固定职责（战略性与项目性）、日常重复性工作（岗位"日常底色"）。\n` +
        `§1.3 上下游协作关系：上游协作方、平级协同方、下游协作方。\n` +
        `§1.4 工具与环境：按岗位类型列出实际使用的工具、平台、设备和协作环境，不要套用数据分析模板。\n` +
        `§1.5 产出物清单：周期性产出、项目性产出。\n` +
        `§2 岗位链路区分：\n` +
        `§2.1 写清该岗位与相邻岗位的区分，例如商业分析 / 数据科学 / 数据分析 / 数据研发 / 经营分析等，以及上下游协作关系。\n` +
        `§3 公司本岗位详情：只使用用户已提供和追问确认的信息，未确认字段写"待确认"。必须包含公司名称（只填用户已确认的公司名，未确认写"待确认"），并按以下小节组织：\n` +
        `§3.1 组织归属与汇报关系。\n` +
        `§3.2 业务场景。\n` +
        `§3.3 岗位价值与痛点。\n` +
        `§3.4 现有工作基础与资源环境。\n` +
        `§4 简历筛选标准：\n` +
        `§4.1 岗位 JD（原始要求）：必须原样复制用户提供的 JD 文本，不要总结、不要改写、不要删减；若用户未提供原始 JD，写"用户未提供原始 JD"，绝对不要把会议转录当作 JD。\n` +
        `§4.2 筛选标准（内部补充），再拆为硬性指标、软性素质、经验要求和加分项。\n` +
        `§5 信息来源与更新说明：根据用户材料以及 §3/§4 中的待确认内容自动生成变体，不固定模板，不要求用户回答；包含信息来源、更新建议、免责声明。\n` +
        `§6 AI 上下文文档：固定协议原样输出，data 输出空对象 {}，下方 Markdown 自动汇总全文。\n\n` +
        `data 字段名使用中文，例如 "核心定位"、"组织位置"、"核心价值主张"、"固定职责"、"日常重复性工作"、"上游协作方"、"下游协作方"、"工具与环境"、"产出物清单"、"组织归属与汇报关系"、"业务场景"、"岗位价值与痛点"、"现有工作基础与资源环境"、"岗位 JD"、"筛选标准"、"信息来源"。\n` +
        `meta.company、meta.department 未确认时输出空字符串 ""。只整理用户提供的信息，AI 推断字段显式标记。字段值必须是有意义的中文文字，禁止输出 true/false；如需表示是否具备，写“是”或“否”。只输出 JSON，不要解释。`,
    },
  ];
}

export function buildRefreshS5Messages(graph: JobGraph): ChatMessage[] {
  const s3 = JSON.stringify(graph.sections.s3?.data ?? {}, null, 2);
  const s4 = JSON.stringify(graph.sections.s4?.data ?? {}, null, 2);
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `请根据用户材料和当前图谱 §3/§4 内容，自动生成 §5 信息来源与更新说明。\n` +
        `要求：不固定模板，依据材料与待确认项生成变体；不要编造新事实；不要要求用户回答。\n\n` +
        `当前 §3 公司本岗位详情：\n${s3}\n\n` +
        `当前 §4 简历筛选标准：\n${s4}\n\n` +
        `输出 JSON：{"s5":{"role":"source_info","source":"generated","data":{"信息来源":"...","更新建议":"...","免责声明":"..."}}}，只输出 JSON。`,
    },
  ];
}
