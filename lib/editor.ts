import type { JobGraph } from "@/lib/schema";

export interface EditableField {
  section: string;
  key: string;
  eid: string;
  fid: string;
  text: string;
  source?: string;
  label?: string;
}

const FIELD_LABELS: Record<string, string> = {
  positioning: "核心定位",
  orgPosition: "组织位置",
  valueProp: "核心价值主张",
  workGoals: "典型工作目标",
  fixedDuties: "固定职责",
  dailyWork: "日常重复性工作",
  tools: "工具与环境",
  "工具与数据环境": "工具与环境",
  "工具与资源环境": "工具与环境",
  outputs: "产出物清单",
  collaboration: "上下游协作关系",
  org: "组织归属",
  scenario: "核心业务场景",
  pain: "核心痛点",
  screening: "筛选硬性指标",
  businessScenario: "业务场景",
  jobValuePain: "岗位价值与痛点",
  dataBase: "现有数据基础",
  workBaseResources: "现有工作基础与资源环境",
  relatedRoles: "相关岗位区分",
  jdRequirements: "岗位 JD（原始要求）",
  screeningStandards: "筛选标准（内部补充）",
  companyInfo: "公司信息",
  company: "公司名称",
  department: "所属部门",
  teamSize: "团队规模",
  reportingLine: "汇报线",
  companyCulture: "团队文化",
  workTime: "排班要求",
  salary: "薪资待遇",
  salaryRange: "薪资范围",
  benefits: "福利待遇",
  workflow: "工作流程",
  stakeholders: "相关方",
  riskPoints: "风险点",
  hardSkills: "硬性技能",
  softSkills: "软性素质",
  experience: "经验要求",
  certifications: "证书要求",
  additionalRequirements: "加分项",
  sourceNote: "来源说明",
  workLocation: "工作地点",
  prohibitedActions: "禁止行为",
  accountSecurity: "账号安全",
  jobNameProvided: "岗位名称已提供",
  summary: "岗位摘要",
  openQuestions: "待确认问题",
  infoSource: "信息来源",
  updateSuggestion: "更新建议",
  disclaimer: "免责声明",
};

export function fieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? key;
}

export type EditableSnapshot = Record<
  string,
  | {
      html: string;
      text: string;
      section?: string;
      key?: string;
      label?: string;
      fid?: string;
    }
  | string
>;

function normalizeBooleanText(text: string): string {
  return text
    .replace(/([:：]\s*)(?:是|否|true|false)(\s*$)/gm, "");
}

export function normalizeSnapshot(
  snapshot: EditableSnapshot,
): EditableSnapshot {
  const next: EditableSnapshot = {};
  for (const [eid, entry] of Object.entries(snapshot)) {
    if (typeof entry === "string") {
      next[eid] = normalizeBooleanText(entry);
    } else {
      next[eid] = {
        ...entry,
        html: normalizeBooleanText(entry.html),
        text: normalizeBooleanText(entry.text),
      };
    }
  }
  return next;
}

function entryText(entry: { html: string; text: string } | string): string {
  return typeof entry === "string" ? entry : entry.text ?? "";
}

export function graphToFields(graph: JobGraph): EditableField[] {
  const fields: EditableField[] = [];
  let index = 0;
  const fidCounters = new Map<string, number>();
  const nextFid = (sectionKey: string, key: string) => {
    const counterKey = `${sectionKey}::${key}`;
    const occurrence = fidCounters.get(counterKey) ?? 0;
    fidCounters.set(counterKey, occurrence + 1);
    return `${counterKey}::${occurrence}`;
  };
  for (const [sectionKey, section] of Object.entries(graph.sections)) {
    const flatten = (key: string, value: unknown) => {
      if (typeof value === "string") {
        fields.push({
          section: sectionKey,
          key,
          eid: `e${index++}`,
          fid: nextFid(sectionKey, key),
          text: value,
        });
      } else if (Array.isArray(value)) {
        const items = value
          .map((item) =>
            typeof item === "string" ? item : JSON.stringify(item),
          )
          .filter((item) => item.trim());
        if (items.length) {
          fields.push({
            section: sectionKey,
            key,
            eid: `e${index++}`,
            fid: nextFid(sectionKey, key),
            text: items.join("\n"),
          });
        }
      } else if (value && typeof value === "object" && "text" in value) {
        const field = value as { text: string; source?: string };
        fields.push({
          section: sectionKey,
          key,
          eid: `e${index++}`,
          fid: nextFid(sectionKey, key),
          text: String(field.text ?? ""),
          source: field.source,
        });
      } else if (value && typeof value === "object") {
        for (const [nestedKey, nestedValue] of Object.entries(value)) {
          flatten(nestedKey, nestedValue);
        }
      }
    };
    for (const [key, value] of Object.entries(section.data)) {
      flatten(key, value);
    }
  }
  return fields;
}

export function fieldsToSnapshot(fields: EditableField[]): EditableSnapshot {
  const snapshot: EditableSnapshot = {};
  for (const field of fields) {
    snapshot[field.eid] = {
      html: normalizeBooleanText(field.text),
      text: normalizeBooleanText(field.text),
      section: field.section,
      key: field.key,
      fid: field.fid,
      label: field.label ?? fieldLabel(field.key),
    };
  }
  return snapshot;
}

export function applySnapshotToFields(
  fields: EditableField[],
  snapshot?: EditableSnapshot | null,
): EditableField[] {
  if (!snapshot) return fields;
  const fidMap = new Map<
    string,
    { html: string; text: string; label?: string }
  >();
  for (const entry of Object.values(snapshot)) {
    if (entry && typeof entry === "object" && typeof entry.fid === "string") {
      fidMap.set(entry.fid, entry);
    }
  }
  return fields.map((field) => {
    const entry = fidMap.get(field.fid) ?? snapshot[field.eid];
    if (!entry) return field;
    const text = normalizeBooleanText(
      typeof entry === "string" ? entry : entry.text ?? "",
    );
    const label =
      (typeof entry === "object" && entry.label) ||
      field.label ||
      fieldLabel(field.key);
    return { ...field, text, label };
  });
}

export function mergeSnapshotFields(
  fields: EditableField[],
  snapshot?: EditableSnapshot | null,
): EditableField[] {
  const result = applySnapshotToFields(fields, snapshot);
  const known = new Set(result.map((field) => field.eid));
  for (const [eid, entry] of Object.entries(snapshot ?? {})) {
    if (known.has(eid)) continue;
    const meta: { section?: string; key?: string; label?: string } =
      typeof entry === "object" ? entry : {};
    result.push({
      section: meta.section ?? "s1",
      key: meta.key ?? `custom_${eid}`,
      eid,
      fid:
        (typeof entry === "object" && entry.fid) ||
        `custom::${eid}::0`,
      text: entryText(entry),
      label: meta.label ?? "新增内容",
    });
  }
  return result;
}

export function snapshotToFields(
  snapshot: EditableSnapshot,
  sections: Array<{ section: string; key: string }> = [],
): EditableField[] {
  return Object.entries(snapshot).map(([eid, entry], index) => ({
    section: sections[index]?.section ?? "unknown",
    key: sections[index]?.key ?? eid,
    eid,
    fid:
      (typeof entry === "object" && entry.fid) ||
      `${sections[index]?.section ?? "unknown"}::${sections[index]?.key ?? eid}::0`,
    text: typeof entry === "string" ? entry : entry.text ?? "",
  }));
}

export function collectPending(fields: EditableField[]): EditableField[] {
  const pendingMark = /待确认|待完善/;
  return fields.filter(
    (field) =>
      field.section !== "s6" &&
      (field.source === "pending" ||
        !field.text.trim() ||
        pendingMark.test(field.text)),
  );
}

export function groupFieldsBySection(
  fields: EditableField[],
  sectionOrder: string[],
): Record<string, string[]> {
  const groups: Record<string, string[]> = {};
  for (const section of sectionOrder) {
    groups[section] = [];
  }
  for (const field of fields) {
    if (groups[field.section]) {
      groups[field.section].push(field.eid);
    }
  }
  return groups;
}

export function diffSnapshots(
  before: EditableSnapshot,
  after: EditableSnapshot,
): Array<{ key: string; before: string; after: string }> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changes: Array<{ key: string; before: string; after: string }> = [];
  for (const key of keys) {
    const beforeText = before[key] ? entryText(before[key]) : "";
    const afterText = after[key] ? entryText(after[key]) : "";
    if (beforeText !== afterText) {
      changes.push({ key, before: beforeText, after: afterText });
    }
  }
  return changes;
}

export function graphFromVersionData(
  data: Record<string, unknown>,
): JobGraph | null {
  const graph = data.__graph;
  return graph && typeof graph === "object" ? (graph as JobGraph) : null;
}
