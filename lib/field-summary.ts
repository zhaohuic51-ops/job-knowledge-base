import {
  qualifiedJobName,
  type LibraryContext,
} from "@/lib/library-retrieval";

export type FieldKey =
  | "薪资/结算"
  | "汇报关系"
  | "部门"
  | "工作地点"
  | "排班"
  | "用工"
  | "公司"
  | "业务场景"
  | "岗位价值/痛点"
  | "资源环境"
  | "筛选标准";

export type FieldFilterMode = "filled" | "pending" | "all";

const FIELD_RULES: Array<{ key: FieldKey; patterns: RegExp[] }> = [
  {
    key: "薪资/结算",
    patterns: [/薪资/, /薪酬/, /待遇/, /结算/, /赚钱/, /工资/, /钱多/],
  },
  {
    key: "汇报关系",
    patterns: [/汇报/, /上级/, /向谁/],
  },
  {
    key: "部门",
    patterns: [/部门/, /组织归属/],
  },
  {
    key: "工作地点",
    patterns: [/工作地点/, /远程/, /办公地点/],
  },
  {
    key: "排班",
    patterns: [/排班/, /上班时间/],
  },
  {
    key: "用工",
    patterns: [/用工/, /工作方式/, /工作类型/],
  },
  {
    key: "公司",
    patterns: [/公司/],
  },
  {
    key: "业务场景",
    patterns: [/业务场景/, /业务背景/, /核心业务/],
  },
  {
    key: "岗位价值/痛点",
    patterns: [/岗位价值/, /价值/, /痛点/, /为什么招/, /挑战/],
  },
  {
    key: "资源环境",
    patterns: [/资源环境/, /工作基础/, /数据基础/, /现有基础/, /工具环境/],
  },
  {
    key: "筛选标准",
    patterns: [/筛选标准/, /硬性/, /软性/, /经验要求/, /加分项/, /任职要求/],
  },
];

export function extractFieldKey(question: string): FieldKey | null {
  for (const rule of FIELD_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(question))) {
      return rule.key;
    }
  }
  return null;
}

export function extractFieldKeys(question: string): FieldKey[] {
  return FIELD_RULES.filter((rule) =>
    rule.patterns.some((pattern) => pattern.test(question)),
  ).map((rule) => rule.key);
}

export function detectFieldFilterMode(question: string): FieldFilterMode {
  if (
    /没写|没有写|没有记录|未记录|未填|没填|待确认|待完善|为空|空白|缺失/.test(
      question,
    )
  ) {
    return "pending";
  }
  if (
    /写了|有记录|说明了|填了|有没有.*按|有哪些.*写|有哪些.*有|哪些.*说明|哪些.*填/.test(
      question,
    )
  ) {
    return "filled";
  }
  return "all";
}

function findFieldValue(
  context: LibraryContext,
  key: FieldKey,
): string {
  const labelPatterns: Record<FieldKey, RegExp> = {
    "薪资/结算": /薪资|薪酬|待遇|结算|赚钱|工资|钱多/,
    "汇报关系": /汇报|上级|汇报对象/,
    "部门": /部门|组织归属/,
    "工作地点": /工作地点|办公地点/,
    "排班": /排班|上班时间/,
    "用工": /用工|工作方式|工作类型/,
    "公司": /公司名称|^公司$|所属公司/,
    "业务场景": /业务场景|业务背景|核心业务/,
    "岗位价值/痛点": /岗位价值|价值|痛点|为什么招|挑战/,
    "资源环境": /资源环境|工作基础|数据基础|现有基础|工具环境/,
    "筛选标准": /筛选标准|硬性指标|软性素质|经验要求|加分项|任职要求|筛选/,
  };
  const pattern = labelPatterns[key];
  const values: string[] = [];
  const visit = (value: unknown, label: string) => {
    if (typeof value === "string") {
      if (pattern.test(label) && value.trim()) {
        values.push(value.trim());
      }
      return;
    }
    if (Array.isArray(value)) {
      const joined = value
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
        .join("\n");
      if (pattern.test(label) && joined) values.push(joined);
      return;
    }
    if (value && typeof value === "object" && "text" in value) {
      const field = value as { text?: unknown; label?: unknown };
      const fieldLabel = String(field.label ?? label);
      if (pattern.test(fieldLabel)) {
        const text = String(field.text ?? "").trim();
        if (text) values.push(text);
      }
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        visit(child, key);
      }
    }
  };
  for (const sectionKey of ["s3", "s4", "s5"]) {
    const section = context.graph.sections[
      sectionKey as keyof typeof context.graph.sections
    ];
    if (!section) continue;
    for (const [fieldKey, value] of Object.entries(section.data)) {
      visit(value, fieldKey);
    }
  }
  if (key === "公司" && context.graph.meta.company) {
    values.push(context.graph.meta.company);
  }
  if (key === "部门" && context.graph.meta.department) {
    values.push(context.graph.meta.department);
  }
  const unique = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  return unique.join(" / ");
}

export function buildFieldSummary(
  contexts: LibraryContext[],
  key: FieldKey,
  filterMode: FieldFilterMode = "all",
  maxChars = contexts.length > 1 ? 220 : Infinity,
): string {
  const rows = contexts
    .map((context) => {
      const value = findFieldValue(context, key);
      const filled =
        value &&
        value !== "待确认" &&
        value !== "待完善" &&
        !/^待确认/.test(value);
      if (filterMode === "filled" && !filled) return null;
      if (filterMode === "pending" && filled) return null;
      const display = filled
        ? value.length > maxChars
          ? `${value.slice(0, maxChars)}…（摘要）`
          : value
        : "未记录，待完善";
      return `- ${qualifiedJobName(context)}：${display}`;
    })
    .filter((row): row is string => Boolean(row));
  if (!rows.length) {
    return `${key}：${filterMode === "pending" ? "没有待确认/缺失记录" : "暂无已填写记录"}`;
  }
  return `字段：${key}\n${rows.join("\n")}`;
}
