import type { JobGraph } from "@/lib/schema";
import { graphToMarkdown } from "@/lib/exporter";

function lineStart(text: string, needle: string): number {
  const index = text.indexOf(needle);
  if (index < 0) return -1;
  return text.lastIndexOf("\n", index) + 1;
}

export function companySectionsMarkdown(graph: JobGraph): string {
  const markdown = graphToMarkdown(graph).replace(
    /[（(][a-z_]+[）)]/g,
    "",
  );
  const section3Index =
    lineStart(markdown, "## §3 公司本岗位详情") >= 0
      ? lineStart(markdown, "## §3 公司本岗位详情")
      : lineStart(markdown, "§3 公司本岗位详情");
  const section6Index =
    lineStart(markdown, "# §6 AI 上下文文档") >= 0
      ? lineStart(markdown, "# §6 AI 上下文文档")
      : lineStart(markdown, "§6 AI 上下文文档");
  if (section3Index < 0) {
    return section6Index >= 0
      ? markdown.slice(0, section6Index).trim()
      : markdown.trim();
  }
  return markdown
    .slice(section3Index, section6Index >= 0 ? section6Index : undefined)
    .trim();
}

export function industrySectionsMarkdown(graph: JobGraph): string {
  const markdown = graphToMarkdown(graph).replace(
    /[（(][a-z_]+[）)]/g,
    "",
  );
  const section1Index =
    lineStart(markdown, "## §1 岗位全景信息") >= 0
      ? lineStart(markdown, "## §1 岗位全景信息")
      : lineStart(markdown, "§1 岗位全景信息");
  const section3Index =
    lineStart(markdown, "## §3 公司本岗位详情") >= 0
      ? lineStart(markdown, "## §3 公司本岗位详情")
      : lineStart(markdown, "§3 公司本岗位详情");
  if (section1Index < 0) return "";
  return markdown
    .slice(section1Index, section3Index >= 0 ? section3Index : undefined)
    .trim();
}

function findFieldText(
  data: Record<string, unknown>,
  pattern: RegExp,
): string | null {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && "text" in value) {
      const field = value as { text?: unknown; label?: unknown };
      const label = String(field.label ?? key);
      if (pattern.test(label)) {
        return String(field.text ?? "").trim();
      }
    } else if (value && typeof value === "object") {
      const nested = findFieldText(
        value as Record<string, unknown>,
        pattern,
      );
      if (nested !== null) return nested;
    }
  }
  return null;
}

function setFieldText(
  data: Record<string, unknown>,
  pattern: RegExp,
  value: string,
): boolean {
  for (const [key, item] of Object.entries(data)) {
    if (item && typeof item === "object" && "text" in item) {
      const field = item as { text?: unknown; label?: unknown };
      const label = String(field.label ?? key);
      if (pattern.test(label)) {
        field.text = value;
        return true;
      }
    } else if (item && typeof item === "object") {
      if (
        setFieldText(item as Record<string, unknown>, pattern, value)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function normalizeGraphConsistency(graph: JobGraph): JobGraph {
  const next: JobGraph = JSON.parse(JSON.stringify(graph));
  const section3 = next.sections.s3?.data ?? {};
  const companyField = findFieldText(
    section3,
    /公司名称|^公司$|所属公司/,
  );
  const departmentField = findFieldText(
    section3,
    /所属部门|^部门$/,
  );
  const metaCompany = (next.meta.company ?? "").trim();
  const metaDepartment = (next.meta.department ?? "").trim();

  if (companyField && companyField !== "待确认" && companyField !== "待完善") {
    next.meta.company = companyField;
  } else if (
    metaCompany &&
    metaCompany !== "待确认" &&
    metaCompany !== "待完善"
  ) {
    setFieldText(section3, /公司名称|^公司$|所属公司/, metaCompany);
  }

  if (
    departmentField &&
    departmentField !== "待确认" &&
    departmentField !== "待完善"
  ) {
    next.meta.department = departmentField;
  } else if (
    metaDepartment &&
    metaDepartment !== "待确认" &&
    metaDepartment !== "待完善"
  ) {
    setFieldText(section3, /所属部门|^部门$/, metaDepartment);
  }

  return next;
}
