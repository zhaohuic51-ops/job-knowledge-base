import type { AppDb, MapRecord } from "@/lib/db";
import {
  getCurrentGraph,
  getCurrentSnapshot,
} from "@/lib/graph-repo";
import type { EditableSnapshot } from "@/lib/editor";
import { applySnapshotToGraph } from "@/lib/exporter";
import type { JobGraph } from "@/lib/schema";
import {
  companySectionsMarkdown,
  industrySectionsMarkdown,
  normalizeGraphConsistency,
} from "@/lib/graph-content";
import {
  buildEmbeddingText,
  cosineSimilarity,
  embedTexts,
  selectTopMaps,
  type EmbeddingConfig,
} from "@/lib/embeddings";

export const RETRIEVAL_TOP_N = Number(process.env.RETRIEVAL_TOP_N) || 30;
export const DEEP_READ_TOP_N = Number(process.env.DEEP_READ_TOP_N) || 5;
export const EMBEDDING_MIN_SCORE =
  Number(process.env.EMBEDDING_MIN_SCORE) || 0.25;

const markdownCache = new Map<
  string,
  { company: string; reference: string }
>();

export type QuestionMode = "broad" | "focused";

const BROAD_KEYWORDS = [
  "有哪些",
  "所有",
  "全部",
  "对比",
  "汇总",
  "区别",
  "覆盖",
  "清单",
  "方向",
  "分类",
  "一览",
  "哪几个",
  "多少个",
];

const STRONG_FOCUSED_KEYWORDS = [
  "职责",
  "汇报",
  "要求",
  "薪资",
  "谁",
  "适合",
  "匹配",
  "怎么样",
  "是什么",
  "怎么",
  "哪个岗位",
];

export function classifyQuestionMode(question: string): QuestionMode {
  return BROAD_KEYWORDS.some((keyword) => question.includes(keyword))
    ? "broad"
    : "focused";
}

export function needsLLMQuestionClassification(question: string): boolean {
  const isBroad = BROAD_KEYWORDS.some((keyword) => question.includes(keyword));
  const isFocused = STRONG_FOCUSED_KEYWORDS.some((keyword) =>
    question.includes(keyword),
  );
  return !isBroad && !isFocused;
}

export function filterRelevantIds(
  question: string,
  ids: string[],
  scores: Record<string, number>,
  minScore = EMBEDDING_MIN_SCORE,
  mode?: QuestionMode,
): string[] {
  if ((mode ?? classifyQuestionMode(question)) === "broad") return ids;
  const topScore = Math.max(0, ...ids.map((id) => scores[id] ?? 0));
  return topScore >= minScore ? ids : [];
}

export interface LibraryContext {
  id: string;
  name: string;
  markdown: string;
  referenceMarkdown: string;
  graph: JobGraph;
  versionId: string;
}

export function qualifiedJobName(
  context: Pick<LibraryContext, "name" | "graph">,
): string {
  const parts = [context.name];
  const company = context.graph.meta.company?.trim();
  const department = context.graph.meta.department?.trim();
  if (company && company !== "待确认" && company !== "待完善") {
    parts.push(company);
  }
  if (
    department &&
    department !== company &&
    department !== "待确认" &&
    department !== "待完善"
  ) {
    parts.push(department);
  }
  return parts.length > 1 ? parts.join(" · ") : context.name;
}

function jobContentMarkdown(graph: JobGraph): string {
  return companySectionsMarkdown(graph);
}

function buildEffectiveGraph(
  mapId: string,
  snapshots: Record<string, Record<string, unknown>> | undefined,
  db: AppDb,
): JobGraph | null {
  const graph = getCurrentGraph(db, mapId);
  if (!graph) return null;
  const dbSnapshot = getCurrentSnapshot(db, mapId) as EditableSnapshot | null;
  const clientSnapshot = snapshots?.[mapId] as
    | Record<string, unknown>
    | undefined;
  const snapshot = clientSnapshot ?? dbSnapshot;
  const effective = snapshot
    ? applySnapshotToGraph(graph, snapshot as EditableSnapshot)
    : graph;
  return normalizeGraphConsistency(effective);
}

export function buildLibraryContexts(
  maps: MapRecord[],
  snapshots: Record<string, Record<string, unknown>> | undefined,
  db: AppDb,
): LibraryContext[] {
  const contexts: LibraryContext[] = [];
  for (const map of maps) {
    const graph = buildEffectiveGraph(map.id, snapshots, db);
    if (!graph) continue;
    const jobName = graph.meta.jobName || map.job_name;
    const versionId = `${db.getCurrentVersion(map.id)?.id ?? ""}:s345`;
    const clientSnapshot = snapshots?.[map.id];
    const snapshot = clientSnapshot ?? getCurrentSnapshot(db, map.id);
    const snapshotKey = JSON.stringify(snapshot ?? null);
    const cacheKey = `${versionId}:${snapshotKey}`;
    const cached = markdownCache.get(cacheKey);
    const markdown = cached?.company ?? jobContentMarkdown(graph);
    const referenceMarkdown =
      cached?.reference ?? industrySectionsMarkdown(graph);
    if (!cached) {
      if (markdownCache.size > 2000) {
        const firstKey = markdownCache.keys().next().value;
        if (firstKey !== undefined) markdownCache.delete(firstKey);
      }
      markdownCache.set(cacheKey, {
        company: markdown,
        reference: referenceMarkdown,
      });
    }
    contexts.push({
      id: map.id,
      name: jobName,
      markdown,
      referenceMarkdown,
      graph,
      versionId,
    });
  }
  return contexts;
}

export function buildRetrievalSummaries(contexts: LibraryContext[]): string[] {
  return contexts.map(
    (context) =>
      `[${context.id}] 岗位：${context.name}\n` +
      `公司：${context.graph.meta.company ?? ""}\n` +
      `部门：${context.graph.meta.department ?? ""}\n` +
      `内容摘要：${context.markdown.slice(0, 1200)}`,
  );
}

export interface RetrievalBrief {
  id: string;
  name: string;
  brief: string;
}

export function buildRetrievalBriefs(
  contexts: LibraryContext[],
  maxChars = 600,
): RetrievalBrief[] {
  return contexts.map((context) => {
    const body = context.markdown
      .replace(/^#+\s*/gm, "")
      .slice(0, maxChars);
    return {
      id: context.id,
      name: context.name,
      brief:
        `岗位：${context.name}\n` +
        `公司：${context.graph.meta.company ?? ""}\n` +
        `部门：${context.graph.meta.department ?? ""}\n` +
        body,
    };
  });
}

export function buildAnswerContext(input: {
  contexts: LibraryContext[];
  selectedIds: string[];
  question: string;
  briefs?: RetrievalBrief[];
  deepReadTopN?: number;
  mode?: QuestionMode;
}): string {
  const selected = input.selectedIds
    .map((id) => input.contexts.find((item) => item.id === id))
    .filter((item): item is LibraryContext => Boolean(item));
  const briefs =
    input.briefs ??
    buildRetrievalBriefs(selected);
  const briefById = new Map(briefs.map((item) => [item.id, item.brief]));

  if ((input.mode ?? classifyQuestionMode(input.question)) === "broad") {
    return selected
      .map(
        (item) =>
          `### 岗位：${item.name}\n${briefById.get(item.id) ?? ""}\n\n`,
      )
      .join("");
  }

  const deepCount = input.deepReadTopN ?? DEEP_READ_TOP_N;
  const deepIds = new Set(
    selected.slice(0, deepCount).map((item) => item.id),
  );
  return selected
    .map((item) => {
      if (deepIds.has(item.id)) {
        return `### 岗位：${item.name}\n${item.markdown}\n\n`;
      }
      return `### 岗位：${item.name}\n${briefById.get(item.id) ?? ""}\n\n`;
    })
    .join("");
}

export async function retrieveByEmbeddings(input: {
  db: AppDb;
  contexts: LibraryContext[];
  snapshots: Record<string, Record<string, unknown>> | undefined;
  question: string;
  config: EmbeddingConfig;
  embed?: typeof embedTexts;
}): Promise<{ ids: string[]; scores: Record<string, number> }> {
  const embed = input.embed ?? embedTexts;
  const [questionVector] = await embed([input.question], input.config);
  const vectorsByMap = new Map<string, number[]>();
  const pending: Array<{
    context: LibraryContext;
    text: string;
    store: boolean;
  }> = [];

  for (const context of input.contexts) {
    const snapshot = input.snapshots?.[context.id];
    if (snapshot) {
      const graph = buildEffectiveGraph(context.id, input.snapshots, input.db);
      if (!graph) continue;
      pending.push({
        context,
        text: buildEmbeddingText(graph),
        store: false,
      });
      continue;
    }
    const stored = input.db.getEmbedding(context.id);
    if (stored && stored.version_id === context.versionId) {
      vectorsByMap.set(context.id, JSON.parse(stored.embedding) as number[]);
    } else {
      pending.push({
        context,
        text: buildEmbeddingText(context.graph),
        store: true,
      });
    }
  }

  if (pending.length) {
    const vectors = await embed(
      pending.map((item) => item.text),
      input.config,
    );
    pending.forEach((item, index) => {
      vectorsByMap.set(item.context.id, vectors[index]);
      if (item.store) {
        input.db.upsertEmbedding(
          item.context.id,
          item.context.versionId,
          vectors[index],
          input.config.model,
        );
      }
    });
  }

  const entries = input.contexts
    .filter((context) => vectorsByMap.has(context.id))
    .map((context) => ({
      id: context.id,
      vector: vectorsByMap.get(context.id)!,
    }));
  const ids = selectTopMaps(questionVector, entries, RETRIEVAL_TOP_N);
  const scores: Record<string, number> = {};
  for (const entry of entries) {
    scores[entry.id] = cosineSimilarity(questionVector, entry.vector);
  }
  return { ids, scores };
}
