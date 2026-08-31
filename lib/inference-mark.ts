import type { JobGraph } from "@/lib/schema";
import { auditTextCoverage, normalizeAuditText } from "@/lib/audit-text";

const MATERIAL_COVERAGE_THRESHOLD = 0.8;

function markField(
  value: unknown,
  knownText: string,
): unknown {
  if (typeof value === "string") {
    const text = value.trim();
    if (
      !text ||
      /待确认|待完善/.test(text) ||
      (text.length >= 2 &&
        auditTextCoverage(normalizeAuditText(text), knownText) >=
          MATERIAL_COVERAGE_THRESHOLD)
    ) {
      return value;
    }
    return { text: `${text}（待确认：AI 推断）`, source: "ai_inferred" };
  }
  if (value && typeof value === "object" && "text" in value) {
    const field = value as { text?: unknown; source?: unknown };
    const text = String(field.text ?? "").trim();
    if (
      !text ||
      /待确认|待完善/.test(text) ||
      (text.length >= 2 &&
        auditTextCoverage(normalizeAuditText(text), knownText) >=
          MATERIAL_COVERAGE_THRESHOLD)
    ) {
      return value;
    }
    return {
      ...field,
      text: `${text}（待确认：AI 推断）`,
      source: "ai_inferred",
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      typeof item === "string"
        ? markField(item, knownText)
        : item,
    );
  }
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      next[key] = markField(child, knownText);
    }
    return next;
  }
  return value;
}

export function markInferredCompanyFields(
  graph: JobGraph,
  knownTexts: string[],
): JobGraph {
  const next: JobGraph = JSON.parse(JSON.stringify(graph));
  const knownText = normalizeAuditText(
    knownTexts.filter(Boolean).join("\n"),
  );
  for (const sectionKey of ["s3", "s4"] as const) {
    const section = next.sections[sectionKey];
    for (const [key, value] of Object.entries(section.data)) {
      section.data[key] = markField(value, knownText);
    }
  }
  return next;
}
