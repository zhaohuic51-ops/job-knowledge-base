import {
  qualifiedJobName,
  type LibraryContext,
} from "@/lib/library-retrieval";
import type { FieldFilterMode } from "@/lib/field-summary";

const DUTY_PATTERN = /岗位JD|JD|岗位职责|职责要求|工作职责|职位描述|岗位描述/;

function collectDutyTexts(context: LibraryContext): string[] {
  const texts: string[] = [];
  const visit = (value: unknown, label: string) => {
    if (typeof value === "string") {
      if (DUTY_PATTERN.test(label) && value.trim()) {
        texts.push(value.trim());
      }
      return;
    }
    if (value && typeof value === "object" && "text" in value) {
      const field = value as { text?: unknown; label?: unknown };
      const fieldLabel = String(field.label ?? label);
      if (DUTY_PATTERN.test(fieldLabel)) {
        const text = String(field.text ?? "").trim();
        if (text) texts.push(text);
      }
      return;
    }
    if (Array.isArray(value)) {
      const text = value
        .map((item) => (typeof item === "string" ? item : ""))
        .filter(Boolean)
        .join("\n");
      if (DUTY_PATTERN.test(label) && text) texts.push(text);
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        visit(child, key);
      }
    }
  };
  const sections = context.graph.sections.s4 ?? context.graph.sections.s3;
  for (const [key, value] of Object.entries(sections.data)) {
    visit(value, key);
  }
  return texts;
}

function extractDutySummary(context: LibraryContext): string {
  const combined = collectDutyTexts(context).join("\n");
  if (!combined || /^待确认|^待完善/.test(combined)) {
    return "未记录职责，待完善";
  }
  const duties = combined
    .split(/(?:任职资格|任职要求|岗位要求|资格要求)/i)[0]
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
  if (!duties) return "未记录职责，待完善";
  const looksLikeRequirementsOnly =
    /达到|精通|优先|经验|熟悉|要求/.test(duties) &&
    !/负责|完成|制定|执行|主导|维护|推动|跟进|搭建|规划|配合|交付|开发|运营|开发|优化|落地/.test(
      duties,
    );
  return looksLikeRequirementsOnly
    ? "未记录职责，仅记录了任职要求"
    : duties;
}

export function buildDutySummary(
  contexts: LibraryContext[],
  filterMode: FieldFilterMode = "all",
): string {
  return contexts
    .map((context) => {
      const summary = extractDutySummary(context);
      const filled =
        summary !== "未记录职责，待完善" &&
        !summary.startsWith("未记录职责");
      if (filterMode === "filled" && !filled) return null;
      if (filterMode === "pending" && filled) return null;
      return `- ${qualifiedJobName(context)}：${summary}`;
    })
    .filter((row): row is string => Boolean(row))
    .join("\n");
}
