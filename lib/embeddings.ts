import type { AppDb } from "@/lib/db";
import {
  getStoredApiKey,
  getStoredEmbeddingKey,
} from "@/lib/settings";
import type { JobGraph } from "@/lib/schema";
import {
  companySectionsMarkdown,
  industrySectionsMarkdown,
} from "@/lib/graph-content";
import { getCurrentGraph } from "@/lib/graph-repo";

export const EMBEDDING_MODEL =
  process.env.EMBEDDING_MODEL ?? "doubao-embedding-vision-251215";
export const EMBEDDING_BASE_URL =
  process.env.EMBEDDING_BASE_URL ?? "https://ark.cn-beijing.volces.com/api/v3";
export const EMBEDDING_MAX_CHARS = 8000;
export const EMBEDDING_CONCURRENCY =
  Number(process.env.EMBEDDING_CONCURRENCY) || 5;
const EMBEDDING_UNAVAILABLE_KEY = "embedding_unavailable_until";

export interface EmbeddingConfig {
  model: string;
  baseURL: string;
  apiKey: string;
}

export function getEmbeddingConfig(
  db: AppDb,
  accountId = "default",
): EmbeddingConfig {
  return {
    model: EMBEDDING_MODEL,
    baseURL: EMBEDDING_BASE_URL,
    apiKey:
      getStoredEmbeddingKey(db, accountId) ??
      getStoredApiKey(db, accountId) ??
      process.env.EMBEDDING_API_KEY ??
      process.env.DEFAULT_API_KEY ??
      "",
  };
}

export function isEmbeddingConfigured(config: EmbeddingConfig): boolean {
  return Boolean(config.apiKey && config.model && config.baseURL);
}

export function isEmbeddingUnavailable(db: AppDb): boolean {
  const until = db.getSetting(EMBEDDING_UNAVAILABLE_KEY);
  if (!until) return false;
  return new Date(until).getTime() > Date.now();
}

export function markEmbeddingUnavailable(db: AppDb, minutes = 10) {
  db.setSetting(
    EMBEDDING_UNAVAILABLE_KEY,
    new Date(Date.now() + minutes * 60_000).toISOString(),
  );
}

export function clearEmbeddingUnavailable(db: AppDb) {
  db.setSetting(EMBEDDING_UNAVAILABLE_KEY, "");
}

export async function embedTexts(
  texts: string[],
  config: EmbeddingConfig,
): Promise<number[][]> {
  if (!texts.length) return [];
  const baseURL = config.baseURL.replace(/\/+$/, "");
  async function embedOne(text: string): Promise<number[]> {
    const response = await fetch(`${baseURL}/embeddings/multimodal`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        input: [{ type: "text", text }],
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `embedding request failed: ${response.status} ${detail.slice(0, 200)}`,
      );
    }
    const data = (await response.json()) as {
      data?: { embedding?: number[] };
    };
    const embedding = data.data?.embedding;
    if (!embedding) {
      throw new Error("embedding response missing vector");
    }
    return embedding;
  }

  const vectors: number[][] = [];
  for (let index = 0; index < texts.length; index += EMBEDDING_CONCURRENCY) {
    const batch = texts.slice(index, index + EMBEDDING_CONCURRENCY);
    const results = await Promise.all(batch.map((text) => embedOne(text)));
    vectors.push(...results);
  }
  return vectors;
}

export function buildEmbeddingText(graph: JobGraph): string {
  const facts = companySectionsMarkdown(graph);
  const reference = industrySectionsMarkdown(graph);
  const body = [
    facts ? `【公司事实】\n${facts}` : "",
    reference ? `【行业参考】\n${reference}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const prefix =
    `岗位名称：${graph.meta.jobName}\n` +
    `公司：${graph.meta.company ?? ""}\n` +
    `部门：${graph.meta.department ?? ""}\n`;
  return `${prefix}${body}`.slice(0, EMBEDDING_MAX_CHARS);
}

export async function rebuildAccountEmbeddings(input: {
  db: AppDb;
  accountId: string;
  config: EmbeddingConfig;
  embed?: typeof embedTexts;
}): Promise<{ total: number; rebuilt: number }> {
  const embed = input.embed ?? embedTexts;
  const maps = input.db.listMaps(input.accountId);
  let rebuilt = 0;
  for (const map of maps) {
    const version = input.db.getCurrentVersion(map.id);
    const graph = version ? getCurrentGraph(input.db, map.id) : null;
    if (!version || !graph) continue;
    const [vector] = await embed([buildEmbeddingText(graph)], input.config);
    input.db.upsertEmbedding(map.id, version.id, vector, input.config.model);
    rebuilt += 1;
  }
  return { total: maps.length, rebuilt };
}

export async function rebuildMapEmbedding(input: {
  db: AppDb;
  mapId: string;
  config: EmbeddingConfig;
  embed?: typeof embedTexts;
}): Promise<boolean> {
  const version = input.db.getCurrentVersion(input.mapId);
  const graph = version ? getCurrentGraph(input.db, input.mapId) : null;
  if (!version || !graph) return false;
  const [vector] = await (input.embed ?? embedTexts)(
    [buildEmbeddingText(graph)],
    input.config,
  );
  input.db.upsertEmbedding(input.mapId, version.id, vector, input.config.model);
  return true;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dot / denominator;
}

export function selectTopMaps(
  questionVector: number[],
  entries: Array<{ id: string; vector: number[] }>,
  topN: number,
): string[] {
  return entries
    .map((entry) => ({
      id: entry.id,
      score: cosineSimilarity(questionVector, entry.vector),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
    .map((entry) => entry.id);
}
