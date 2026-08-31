export const NEGATION_PATTERN =
  /没有|未找到|未记载|未写明|不存在|无法回答|没有相关|没有明确|暂时没有|查不到/;

const FEATURE_WORDS = [
  "汇报",
  "资源",
  "客户名单",
  "薪资",
  "部门",
  "职责",
  "要求",
  "团队规模",
];

export function extractAnswerCheckKeywords(
  question: string,
  historyText: string,
  names: string[],
): string[] {
  const search = `${question}\n${historyText}`;
  const mentioned = names.filter(
    (name) => name.length > 0 && search.includes(name),
  );
  const features = FEATURE_WORDS.filter((word) => search.includes(word));
  return [...new Set([...mentioned, ...features])];
}

export function needsAnswerRecheck(input: {
  answer: string;
  keywords: string[];
  context: string;
}): boolean {
  if (!NEGATION_PATTERN.test(input.answer)) return false;
  if (!input.keywords.length) return false;
  return input.keywords.some((keyword) => input.context.includes(keyword));
}

export function missingQuestionNumbers(
  questions: string[],
  answer: string,
): number[] {
  if (questions.length <= 1) return [];
  const answered = new Set<number>();
  const pattern = /(?:^|\n)\s*(\d+)[.、)]\s*/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(answer)) !== null) {
    const number = Number(match[1]);
    if (Number.isInteger(number)) answered.add(number);
  }
  return questions
    .map((_, index) => index + 1)
    .filter((number) => !answered.has(number));
}

export function hasEnoughNumberedAnswers(
  questions: string[],
  answer: string,
): boolean {
  return missingQuestionNumbers(questions, answer).length === 0;
}
