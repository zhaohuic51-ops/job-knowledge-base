import { afterEach, describe, expect, it, vi } from "vitest";
import Database from "better-sqlite3";
import { AppDb } from "@/lib/db";
import type { JobGraph } from "@/lib/schema";
import {
  buildEmbeddingText,
  clearEmbeddingUnavailable,
  cosineSimilarity,
  embedTexts,
  EMBEDDING_CONCURRENCY,
  isEmbeddingUnavailable,
  markEmbeddingUnavailable,
  rebuildAccountEmbeddings,
  rebuildMapEmbedding,
  selectTopMaps,
} from "@/lib/embeddings";
import { saveGraphAsVersion } from "@/lib/graph-repo";

function makeDb() {
  const db = new AppDb(new Database(":memory:"));
  db.init();
  return db;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function graphJson(): JobGraph {
  return {
    meta: { jobName: "产品运营", company: "示例公司", department: "增长运营部门" },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: {
          positioning: { text: "推动增长", source: "material" },
          orgPosition: { text: "增长部门", source: "material" },
          fixedDuties: { text: "指标体系", source: "material" },
          dailyWork: { text: "取数报表", source: "material" },
          outputs: { text: "增长报告", source: "material" },
        },
      },
      s2: {
        role: "chain",
        source: "ai_inferred",
        data: { relatedRoles: { text: "商业分析", source: "ai_inferred" } },
      },
      s3: {
        role: "company",
        source: "interview",
        data: {
          org: { text: "汇报给 CTO", source: "material" },
          scenario: { text: "B 转 C", source: "material" },
          pain: { text: "数据质量差", source: "material" },
          workBaseResources: { text: "Hive", source: "material" },
        },
      },
      s4: {
        role: "screening",
        source: "mixed",
        data: {
          jdRequirements: { text: "本科以上", source: "material" },
          screeningStandards: { text: "硬性指标", source: "material" },
        },
      },
      s5: {
        role: "source_info",
        source: "user_input",
        data: {
          infoSource: { text: "访谈", source: "material" },
          updateSuggestion: { text: "季度更新", source: "material" },
          disclaimer: { text: "以实际沟通为准", source: "material" },
        },
      },
      s6: {
        role: "ai_context",
        source: "generated",
        data: { context: { text: "AI 上下文", source: "generated" } },
      },
    },
  };
}

describe("embeddings", () => {
  it("builds embedding text from graph without the AI protocol section", () => {
    const text = buildEmbeddingText(graphJson());
    expect(text).toContain("岗位名称：产品运营");
    expect(text).toContain("公司：示例公司");
    expect(text).toContain("§3 公司本岗位详情");
    expect(text).toContain("§1 岗位全景信息");
    expect(text).toContain("行业参考");
    expect(text).not.toContain("§6 AI 上下文文档");
  });

  it("computes cosine similarity", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });

  it("selects top maps by similarity", () => {
    const entries = [
      { id: "a", vector: [1, 0, 0] },
      { id: "b", vector: [0.9, 0.1, 0] },
      { id: "c", vector: [0, 0, 1] },
    ];
    expect(selectTopMaps([1, 0, 0], entries, 2)).toEqual(["a", "b"]);
    expect(selectTopMaps([1, 0, 0], entries, 10)).toEqual(["a", "b", "c"]);
  });

  it("marks embedding unavailable for a window and clears it", () => {
    const db = makeDb();
    expect(isEmbeddingUnavailable(db)).toBe(false);
    markEmbeddingUnavailable(db, 10);
    expect(isEmbeddingUnavailable(db)).toBe(true);
    clearEmbeddingUnavailable(db);
    expect(isEmbeddingUnavailable(db)).toBe(false);
    db.close();
  });

  it("embeds texts concurrently and keeps input order", async () => {
    let active = 0;
    let maxActive = 0;
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      const input = JSON.parse(String(init?.body)) as {
        input: Array<{ text: string }>;
      };
      const text = input.input[0].text;
      const marker = text.includes("甲") ? 1 : 2;
      return new Response(
        JSON.stringify({ data: { embedding: [marker] } }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const vectors = await embedTexts(["甲", "乙", "丙", "丁", "戊", "己"], {
      model: "doubao-embedding-vision-251215",
      baseURL: "https://ark.cn-beijing.volces.com/api/v3",
      apiKey: "test",
    });
    expect(vectors).toEqual([[1], [2], [2], [2], [2], [2]]);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(maxActive).toBe(EMBEDDING_CONCURRENCY);
  });

  it("rebuilds embeddings for all current versions of an account", async () => {
    const db = makeDb();
    const account = db.createAccount({
      name: "ccc",
      passwordHash: "hash",
    });
    const map = db.createMap({
      ownerId: account.id,
      jobName: "产品运营",
    });
    const version = saveGraphAsVersion(db, map.id, graphJson(), "v1");
    const fakeEmbed = vi.fn(async () => [[0.1, 0.2, 0.3]]);
    const result = await rebuildAccountEmbeddings({
      db,
      accountId: account.id,
      config: {
        model: "doubao-embedding-vision-251215",
        baseURL: "https://ark.cn-beijing.volces.com/api/v3",
        apiKey: "test",
      },
      embed: fakeEmbed as typeof embedTexts,
    });
    expect(result).toEqual({ total: 1, rebuilt: 1 });
    const row = db.getEmbedding(map.id)!;
    expect(row.version_id).toBe(version.id);
    expect(JSON.parse(row.embedding)).toEqual([0.1, 0.2, 0.3]);
    db.close();
  });

  it("rebuilds a single map embedding after a version save", async () => {
    const db = makeDb();
    const account = db.createAccount({
      name: "ccc",
      passwordHash: "hash",
    });
    const map = db.createMap({
      ownerId: account.id,
      jobName: "产品运营",
    });
    const version = saveGraphAsVersion(db, map.id, graphJson(), "v1");
    const fakeEmbed = vi.fn(async () => [[0.5, 0.6]]);
    const ok = await rebuildMapEmbedding({
      db,
      mapId: map.id,
      config: {
        model: "doubao-embedding-vision-251215",
        baseURL: "https://ark.cn-beijing.volces.com/api/v3",
        apiKey: "test",
      },
      embed: fakeEmbed as typeof embedTexts,
    });
    expect(ok).toBe(true);
    const row = db.getEmbedding(map.id)!;
    expect(row.version_id).toBe(version.id);
    expect(JSON.parse(row.embedding)).toEqual([0.5, 0.6]);
    db.close();
  });
});
