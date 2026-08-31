import type { JobGraph } from "@/lib/schema";

function fieldText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "text" in value) {
    return String((value as { text?: unknown }).text ?? "");
  }
  return "";
}

export function auditGeneratedGraph(
  graph: JobGraph,
  materials: string[],
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const section of Object.values(graph.sections)) {
    for (const value of Object.values(section.data)) {
      const text = fieldText(value).trim();
      if (/^(true|false)$/i.test(text)) {
        reasons.push("字段值包含 true/false");
      }
    }
  }

  const jd =
    graph.sections.s4?.data?.jdRequirements ??
    graph.sections.s4?.data?.["岗位 JD（原始要求）"] ??
    graph.sections.s4?.data?.jdText;
  const jdText = fieldText(jd).trim();
  const materialText = materials.join("\n");
  const looksLikeJdMaterial =
    /岗位职责|任职要求|岗位名称|工作职责|岗位要求|职位描述|岗位描述/.test(
      materialText,
    );
  if (jdText && looksLikeJdMaterial && materialText.trim()) {
    const jdTokens = jdText
      .toLowerCase()
      .split(/[\s，。；：、,.;:]+/)
      .filter((token) => token.length >= 2);
    const overlap = jdTokens.some((token) =>
      materialText.toLowerCase().includes(token),
    );
    if (!overlap) {
      reasons.push("JD 未原样采用用户材料");
    }
  }

  return { ok: reasons.length === 0, reasons };
}
