import type { LibraryContext } from "@/lib/library-retrieval";

export function findExplicitContextIds(
  question: string,
  contexts: LibraryContext[],
): string[] {
  const lower = question.toLowerCase();
  const ids: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  };

  for (const context of contexts) {
    if (
      context.name.length > 0 &&
      lower.includes(context.name.toLowerCase())
    ) {
      add(context.id);
    }
  }

  for (const context of contexts) {
    const nameLower = context.name.toLowerCase();
    for (const token of lower.split(/\s+/)) {
      const clean = token.replace(/[？?，。！!的岗位职责是什么]/g, "").trim();
      if (clean.length < 2) continue;
      if (nameLower.includes(clean) || clean.includes(nameLower)) {
        add(context.id);
        break;
      }
    }
  }

  return ids;
}
