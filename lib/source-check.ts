import {
  qualifiedJobName,
  type LibraryContext,
} from "@/lib/library-retrieval";

export function stripInvalidSources(
  answer: string,
  contexts: LibraryContext[],
): string {
  const lines = answer.split("\n");
  const sourceIndex = lines.findIndex((line) =>
    /^信息来源[：:]/.test(line.trim()),
  );
  if (sourceIndex < 0) return answer;
  const raw = lines[sourceIndex]
    .replace(/^信息来源[：:]\s*/, "")
    .trim();
  const names = raw
    .split(/[、，,]/)
    .map((name) => name.trim())
    .filter(Boolean);
  const valid = names.filter(
    (name) =>
      !/岗位知识库|系统统计|岗位库整体|知识库/.test(name) &&
      contexts.some(
        (context) =>
          context.name === name ||
          qualifiedJobName(context) === name ||
          name.includes(context.name) ||
          context.name.includes(name),
      ),
  );
  if (!valid.length) {
    return lines.filter((_, index) => index !== sourceIndex).join("\n").trim();
  }
  lines[sourceIndex] = `信息来源：${valid.join("、")}`;
  return lines.join("\n");
}

export function ensureSourceLine(
  answer: string,
  contexts: LibraryContext[],
): string {
  if (!contexts.length || /信息来源[：:]/.test(answer)) return answer;
  const names = contexts.map((context) => qualifiedJobName(context));
  return `${answer.trim()}\n\n信息来源：${names.join("、")}`;
}
