import {
  qualifiedJobName,
  type LibraryContext,
} from "@/lib/library-retrieval";
import type { SectionGraph } from "@/lib/schema";

interface FieldEntry {
  label: string;
  text: string;
  source?: string;
}

function collectFields(section: SectionGraph): FieldEntry[] {
  const entries: FieldEntry[] = [];
  const visit = (value: unknown, label: string) => {
    if (value === null || value === undefined) {
      entries.push({ label, text: "" });
      return;
    }
    if (typeof value === "string") {
      entries.push({ label, text: value });
      return;
    }
    if (Array.isArray(value)) {
      entries.push({
        label,
        text: value
          .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
          .join("\n"),
      });
      return;
    }
    if (typeof value === "object") {
      if ("text" in value) {
        const text = String((value as { text?: unknown }).text ?? "");
        const source =
          "source" in value
            ? String((value as { source?: unknown }).source ?? "")
            : "";
        const explicitLabel = "label" in value
          ? String((value as { label?: unknown }).label ?? "")
          : "";
        entries.push({ label: explicitLabel || label, text, source });
        return;
      }
      for (const [key, child] of Object.entries(value)) {
        visit(child, key);
      }
    }
  };
  for (const [key, value] of Object.entries(section.data)) {
    visit(value, key);
  }
  return entries;
}

export function buildJobInventory(contexts: LibraryContext[]): string {
  if (!contexts.length) return "当前岗位库共 0 个岗位。";
  return (
    `当前岗位库共 ${contexts.length} 个岗位：\n` +
    contexts
      .map((context, index) => `${index + 1}. ${qualifiedJobName(context)}`)
      .join("\n")
  );
}

interface CompletenessInfo {
  name: string;
  missing: string[];
  aiInferred: string[];
}

function analyzeCompleteness(
  context: LibraryContext,
): CompletenessInfo {
  const missing: string[] = [];
  const aiInferred: string[] = [];
  const emptySections: string[] = [];
  for (const [sectionKey, section] of Object.entries(context.graph.sections)) {
    if (!["s3", "s4", "s5"].includes(sectionKey)) continue;
    const entries = collectFields(section);
    if (!entries.length) {
      emptySections.push(sectionKey.toUpperCase());
      continue;
    }
    for (const entry of entries) {
      const text = entry.text.trim();
      const isCompanySpecific = ["s3", "s4", "s5"].includes(sectionKey);
      const isAiInferred = isCompanySpecific && entry.source === "ai_inferred";
      if (/待确认|待完善/.test(text) || !text) {
        missing.push(text ? entry.label : `${entry.label}（空）`);
      } else if (isAiInferred) {
        aiInferred.push(entry.label);
      }
    }
  }
  const company = context.graph.meta.company?.trim();
  const department = context.graph.meta.department?.trim();
  const fieldLabels = [...missing, ...aiInferred];
  const hasCompanyField = fieldLabels.some(
    (label) => /公司名称|^公司$|所属公司/.test(label),
  );
  const hasDepartmentField = fieldLabels.some(
    (label) => /所属部门|^部门$/.test(label),
  );
  if (
    !hasCompanyField &&
    (!company || company === "待确认" || company === "待完善")
  ) {
    missing.push("公司");
  }
  if (
    !hasDepartmentField &&
    (!department || department === "待确认" || department === "待完善")
  ) {
    missing.push("部门");
  }
  if (emptySections.length) {
    missing.push(`空章节 ${emptySections.join("、")}`);
  }
  return {
    name: qualifiedJobName(context),
    missing: [...new Set(missing)],
    aiInferred: [...new Set(aiInferred)],
  };
}

export function buildCompletenessReport(
  contexts: LibraryContext[],
): string {
  if (!contexts.length) return "当前岗位库暂无岗位。";
  return contexts
    .map((context) => {
      const info = analyzeCompleteness(context);
      const parts: string[] = [];
      if (info.missing.length) {
        parts.push(
          `待完善 ${info.missing.length} 项（${info.missing.join("、")}）`,
        );
      }
      if (info.aiInferred.length) {
        parts.push(
          `AI 推断待确认 ${info.aiInferred.length} 项（${info.aiInferred.join("、")}）`,
        );
      }
      if (!parts.length) {
        return `- ${info.name}：未检测到自动可识别的缺失项`;
      }
      return `- ${info.name}：${parts.join("；")}`;
    })
    .join("\n");
}

export function buildAggregatedCompletenessReport(
  contexts: LibraryContext[],
): string {
  const byField = new Map<string, string[]>();
  for (const context of contexts) {
    const info = analyzeCompleteness(context);
    const labels = [
      ...info.missing,
      ...info.aiInferred.map((label) => `${label}（AI推断）`),
    ];
    for (const label of new Set(labels)) {
      const jobs = byField.get(label) ?? [];
      jobs.push(info.name);
      byField.set(label, jobs);
    }
  }
  if (!byField.size) {
    return "当前岗位库未检测到自动可识别的缺失项";
  }
  return [...byField.entries()]
    .map(([field, jobs]) => `- ${field}：${jobs.join("、")}`)
    .join("\n");
}
