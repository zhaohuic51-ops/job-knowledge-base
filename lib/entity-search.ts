import type { LibraryContext } from "@/lib/library-retrieval";

const REPORT_PATTERNS = [
  /汇报(?:给|至|向)?\s*([^\s，。；、,;:（）()]+)/g,
  /(?:向)\s*([^\s，。；、,;:（）()]+)\s*(?:汇报)/g,
  /([^\s，。；、,;:（）()]+)\s*再向\s*([^\s，。；、,;:（）()]+)/g,
  /汇报对象[：:]\s*([^\s，。；、,;:（）()]+)/g,
  /负责人[：:]\s*([^\s，。；、,;:（）()]+)/g,
  /(?:上级|领导|主管)[：:]\s*([^\s，。；、,;:（）()]+)/g,
  /(?:直属|直接)?上级[：:]\s*([^\s，。；、,;:（）()]+)/g,
  /团队(?:成员|组成)?[：:]\s*([^\s，。；、,;:（）()]+)/g,
];

export function extractPeopleFromContexts(
  contexts: LibraryContext[],
): string[] {
  const people = new Set<string>();
  for (const context of contexts) {
    const text = `${context.name}\n${context.markdown}`;
    for (const pattern of REPORT_PATTERNS) {
      const regex = new RegExp(pattern.source, "g");
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        for (const group of match.slice(1)) {
          if (
            group &&
            /[a-zA-Z\u4e00-\u9fff]/.test(group) &&
            group.length <= 12
          ) {
            people.add(group.trim());
          }
        }
      }
    }
  }
  return [...people];
}

export function peopleMentionedInSearch(
  searchText: string,
  people: string[],
): string[] {
  const lower = searchText.toLowerCase();
  return people.filter(
    (person) => person.length > 0 && lower.includes(person.toLowerCase()),
  );
}

export function idsContainingPeople(
  contexts: LibraryContext[],
  people: string[],
): string[] {
  if (!people.length) return [];
  const lowerPeople = people.map((person) => person.toLowerCase());
  return contexts
    .filter((context) => {
      const haystack = `${context.name}\n${context.markdown}`.toLowerCase();
      return lowerPeople.some((person) => haystack.includes(person));
    })
    .map((context) => context.id);
}

export function extractPersonSnippets(
  contexts: LibraryContext[],
  people: string[],
  radius = 60,
): string[] {
  if (!people.length) return [];
  const snippets: string[] = [];
  const lowerPeople = people.map((person) => person.toLowerCase());
  for (const context of contexts) {
    const haystack = `${context.name}\n${context.markdown}`.toLowerCase();
    const matchedPeople = lowerPeople.filter((person) =>
      haystack.includes(person),
    );
    if (!matchedPeople.length) continue;
    const matched = new Set<string>();
    let fromIndex = 0;
    let count = 0;
    while (count < 4) {
      let bestIndex = -1;
      let bestPerson = "";
      for (const person of matchedPeople) {
        if (matched.has(person)) continue;
        const index = haystack.indexOf(person, fromIndex);
        if (index >= 0 && (bestIndex < 0 || index < bestIndex)) {
          bestIndex = index;
          bestPerson = person;
        }
      }
      if (bestIndex < 0) break;
      const start = Math.max(0, bestIndex - radius);
      const end = Math.min(
        context.markdown.length,
        bestIndex + bestPerson.length + radius,
      );
      snippets.push(
        `${context.name}：${context.markdown.slice(start, end).replace(/\s+/g, " ").trim()}`,
      );
      matched.add(bestPerson);
      fromIndex = bestIndex + bestPerson.length;
      count += 1;
    }
  }
  return snippets;
}

const STRUCTURED_LABEL_RULES: Array<{ type: string; match: RegExp }> = [
  { type: "company", match: /公司名称|所属公司|^公司$/ },
  { type: "department", match: /^(所属)?部门$/ },
  { type: "location", match: /工作地点/ },
  { type: "schedule", match: /排班/ },
  { type: "settlement", match: /结算|薪资|薪酬|待遇/ },
  { type: "employment", match: /工作方式|用工|工作类型|工作性质/ },
];

function fieldValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "text" in value) {
    return String((value as { text?: unknown }).text ?? "");
  }
  return "";
}

function fieldLabel(key: string, value: unknown): string {
  if (value && typeof value === "object" && "label" in value) {
    const label = (value as { label?: unknown }).label;
    if (typeof label === "string" && label) return label;
  }
  return key;
}

function normalizeEntityValue(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/待确认|待完善|（补充）|\(补充\)|pending/g, "")
    .trim();
}

function splitEntityValues(text: string): string[] {
  return text
    .split(/[/、,，;；\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function extractStructuredEntityMap(
  contexts: LibraryContext[],
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (value: string, id: string) => {
    const normalized = normalizeEntityValue(value);
    if (normalized.length < 2) return;
    const ids = map.get(normalized) ?? [];
    if (!ids.includes(id)) map.set(normalized, [...ids, id]);
  };

  for (const context of contexts) {
    if (context.graph.meta.company) {
      add(context.graph.meta.company, context.id);
    }
    if (context.graph.meta.department) {
      add(context.graph.meta.department, context.id);
    }
    for (const match of context.name.match(/全职|兼职/g) ?? []) {
      add(match, context.id);
    }
    for (const section of Object.values(context.graph.sections)) {
      for (const [key, value] of Object.entries(section.data)) {
        const label = fieldLabel(key, value);
        for (const rule of STRUCTURED_LABEL_RULES) {
          if (rule.match.test(label)) {
            for (const part of splitEntityValues(fieldValue(value))) {
              add(part, context.id);
            }
          }
        }
      }
    }
  }
  return map;
}

export interface StructuredEntityHits {
  ids: string[];
  snippets: string[];
}

export function findStructuredEntityHits(
  contexts: LibraryContext[],
  searchText: string,
  entityMap: Map<string, string[]>,
): StructuredEntityHits {
  const lowerSearch = searchText.toLowerCase();
  const hitIds = new Set<string>();
  const snippets: string[] = [];
  for (const [entity, ids] of entityMap) {
    if (entity.length >= 2 && lowerSearch.includes(entity)) {
      for (const id of ids) {
        if (hitIds.has(id)) continue;
        hitIds.add(id);
        const context = contexts.find((item) => item.id === id);
        if (context) snippets.push(`${context.name}：${entity}`);
      }
    }
  }
  return { ids: [...hitIds], snippets };
}
