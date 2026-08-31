import {
  filterUsableHistory,
  type ChatHistoryItem,
} from "@/lib/chat-history";

export interface RetrievalObjects {
  names: string[];
  people: string[];
  entities: string[];
}

const FRAGMENT_PATTERN =
  /^的|^(职责|业务场景|薪资|汇报关系|筛选标准|工作地点|排班|结算|部门|公司|待遇|痛点|价值|工作基础|资源环境|信息源)呢|^(那|他们|它们|他|她|这个岗位|那个岗位|这岗位|那岗位)|^分别的?/;

export function isFragmentQuestion(question: string): boolean {
  return FRAGMENT_PATTERN.test(question.trim());
}

const GENERAL_SUBJECT_PATTERN =
  /岗位|职位|工作|哪些|所有|全部|哪几个|多少个|对比|区别|公司|部门|团队|谁|哪个/;

export function hasExplicitRetrievalSubject(
  question: string,
  objects: RetrievalObjects,
): boolean {
  if (GENERAL_SUBJECT_PATTERN.test(question)) return true;
  const lower = question.toLowerCase();
  return [...objects.names, ...objects.people, ...objects.entities].some(
    (value) =>
      value.length >= 2 && lower.includes(value.toLowerCase()),
  );
}

export function buildRetrievalText(
  question: string,
  history: ChatHistoryItem[],
  objects: RetrievalObjects,
): string {
  const lastUser = [...history]
    .reverse()
    .find((item) => item.role === "user")?.content
    .trim();
  if (hasExplicitRetrievalSubject(question, objects) || !lastUser) {
    return question;
  }
  return `${question}\n${lastUser}`;
}

export function resolveFragmentQuestion(
  question: string,
  history: ChatHistoryItem[],
): string {
  const trimmed = question.trim();
  const lastUser = [...history]
    .reverse()
    .find((item) => item.role === "user")?.content
    .trim();
  if (/^的/.test(trimmed) && lastUser) {
    return `${lastUser}${trimmed}`;
  }
  if (
    /^(职责|业务场景|薪资|汇报关系|筛选标准|工作地点|排班|结算|部门|公司|待遇|痛点|价值|工作基础|资源环境|信息源)呢/.test(
      trimmed,
    ) &&
    lastUser
  ) {
    return `上一轮提到的：${lastUser}；追问：${trimmed}`;
  }
  if (
    /^分别的?/.test(trimmed) &&
    /职责|工作内容|薪资|汇报|待遇/.test(trimmed) &&
    lastUser
  ) {
    const subject = trimmed
      .replace(/^分别的?/, "")
      .replace(/都(?:是啥|是啥|呢)?$/, "")
      .trim();
    return `所有岗位的${subject || "职责"}分别是什么`;
  }
  if (
    /^(那|他们|它们|他|她|这个岗位|那个岗位|这岗位|那岗位)/.test(
      trimmed,
    ) &&
    lastUser
  ) {
    return `上一轮提到的：${lastUser}；追问：${trimmed}`;
  }
  return question;
}

export function compactAnswer(
  answer: string,
  maxChars = 120,
): string {
  const cleaned = answer
    .replace(/\n*信息来源[：:][^\n]*/g, "")
    .trim();
  const source =
    answer.match(/信息来源[：:]\s*([^\n]+)/)?.[1]?.trim() ?? "";
  const firstSentence = cleaned.split(/(?<=[。！？!?])/)[0] ?? cleaned;
  const text = (firstSentence || cleaned)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
  return source ? `岗位：${source}；结论：${text}` : `结论：${text}`;
}

export function buildCompactConversation(
  history: ChatHistoryItem[],
  maxRounds = 3,
  maxAnswerChars = 120,
  knownNames: string[] = [],
): string {
  const usable = filterUsableHistory(history, { keepSource: true });
  const reversed = [...usable].reverse();
  const pairs: Array<{
    user: ChatHistoryItem;
    assistant: ChatHistoryItem;
  }> = [];

  for (let index = 0; index < reversed.length && pairs.length < maxRounds; index += 1) {
    const assistant = reversed[index];
    if (assistant.role !== "assistant") continue;
    const user = reversed[index + 1];
    if (user?.role !== "user") continue;
    pairs.push({ user, assistant });
  }

  return pairs
    .reverse()
    .map(
      ({ user, assistant }) => {
        const userText = user.content
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 80);
        const mentioned = knownNames.filter(
          (name) =>
            name &&
            (userText.includes(name) || assistant.content.includes(name)),
        );
        const objectLine = knownNames.length
          ? `；对象：${mentioned.join("、") || "未识别"}`
          : "";
        return `- 用户：${userText}${objectLine}\n  ${compactAnswer(assistant.content, maxAnswerChars)}`;
      },
    )
    .join("\n");
}
