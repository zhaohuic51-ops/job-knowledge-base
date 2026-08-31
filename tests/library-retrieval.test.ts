import { describe, expect, it, vi } from "vitest";
import Database from "better-sqlite3";
import { AppDb } from "@/lib/db";
import { saveGraphAsVersion } from "@/lib/graph-repo";
import {
  buildAnswerContext,
  buildLibraryContexts,
  buildRetrievalBriefs,
  buildRetrievalSummaries,
  classifyQuestionMode,
  filterRelevantIds,
  retrieveByEmbeddings,
} from "@/lib/library-retrieval";
import type { JobGraph } from "@/lib/schema";

function makeDb() {
  const db = new AppDb(new Database(":memory:"));
  db.init();
  return db;
}

function graph(jobName: string): JobGraph {
  return {
    meta: { jobName, company: "示例公司", department: "增长运营部门" },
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

const config = {
  model: "doubao-embedding",
  baseURL: "https://example.com/v1",
  apiKey: "test-key",
};

describe("library retrieval", () => {
  it("builds contexts and summaries from maps", () => {
    const db = makeDb();
    const mapA = db.createMap({ jobName: "增长分析师" });
    saveGraphAsVersion(db, mapA.id, graph("增长分析师"));
    const mapB = db.createMap({ jobName: "法务专员" });
    saveGraphAsVersion(db, mapB.id, graph("法务专员"));

    const contexts = buildLibraryContexts(db.listMaps(), undefined, db);
    expect(contexts).toHaveLength(2);
    expect(contexts.map((item) => item.id).sort()).toEqual(
      [mapA.id, mapB.id].sort(),
    );
    expect(contexts[0].markdown).toContain("§3 公司本岗位详情");
    expect(contexts[0].markdown).not.toContain("§1 岗位全景信息");
    expect(contexts[0].markdown).not.toContain("§6 AI 上下文文档");

    const summaries = buildRetrievalSummaries(contexts);
    const analystSummary = summaries.find((item) =>
      item.includes("岗位：增长分析师"),
    );
    expect(analystSummary).toContain("内容摘要：");
    db.close();
  });

  it("retrieves top maps by embedding similarity and persists vectors", async () => {
    const db = makeDb();
    const mapA = db.createMap({ jobName: "增长分析师" });
    saveGraphAsVersion(db, mapA.id, graph("增长分析师"));
    const mapB = db.createMap({ jobName: "法务专员" });
    saveGraphAsVersion(db, mapB.id, graph("法务专员"));
    const contexts = buildLibraryContexts(db.listMaps(), undefined, db);

    const embed = vi.fn(async (texts: string[]) =>
      texts.map((text) => (text.includes("法务") ? [0, 1] : [1, 0])),
    );
    const retrieval = await retrieveByEmbeddings({
      db,
      contexts,
      snapshots: undefined,
      question: "分析师",
      config,
      embed,
    });
    expect(retrieval.ids[0]).toBe(mapA.id);
    expect(retrieval.scores[mapA.id]).toBeCloseTo(1);
    expect(db.getEmbedding(mapA.id)?.version_id).toBeTruthy();
    expect(db.getEmbedding(mapB.id)?.version_id).toBeTruthy();

    const embedAgain = vi.fn(async (texts: string[]) =>
      texts.map(() => [1, 0]),
    );
    await retrieveByEmbeddings({
      db,
      contexts,
      snapshots: undefined,
      question: "分析师",
      config,
      embed: embedAgain,
    });
    expect(embedAgain).toHaveBeenCalledTimes(1);
    expect(embedAgain.mock.calls[0][0]).toEqual(["分析师"]);
    db.close();
  });

  it("embeds unsaved snapshot content without persisting it", async () => {
    const db = makeDb();
    const map = db.createMap({ jobName: "法务专员" });
    saveGraphAsVersion(db, map.id, graph("法务专员"));
    const snapshots = {
      [map.id]: {
        e6: {
          html: "新职责",
          text: "新职责",
          section: "s3",
          key: "org",
          label: "组织归属",
        },
      },
    };
    const contexts = buildLibraryContexts([map], snapshots, db);
    expect(contexts[0].markdown).toContain("新职责");

    const embed = vi.fn(async (texts: string[]) =>
      texts.map(() => [1, 0]),
    );
    const retrieval = await retrieveByEmbeddings({
      db,
      contexts,
      snapshots,
      question: "法务",
      config,
      embed,
    });
    expect(retrieval.ids[0]).toBe(map.id);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(db.getEmbedding(map.id)).toBeNull();
    db.close();
  });

  it("filters weak focused matches but keeps broad questions", () => {
    expect(filterRelevantIds("张文静是谁？", ["a"], { a: 0.17 })).toEqual([]);
    expect(filterRelevantIds("张文静是谁？", ["a"], { a: 0.3 })).toEqual(["a"]);
    expect(filterRelevantIds("有哪些岗位？", ["a"], { a: 0.1 })).toEqual([
      "a",
    ]);
  });

  it("classifies broad and focused questions", () => {
    expect(classifyQuestionMode("岗位知识库有哪些岗位？")).toBe("broad");
    expect(classifyQuestionMode("对比一下这些岗位的区别")).toBe("broad");
    expect(classifyQuestionMode("数据分析师的职责是什么？")).toBe("focused");
  });

  it("builds briefs and adaptive answer context", () => {
    const db = makeDb();
    const names = ["增长分析师", "法务专员", "产品运营"];
    names.forEach((name) => {
      const map = db.createMap({ jobName: name });
      saveGraphAsVersion(db, map.id, graph(name));
    });
    const contexts = buildLibraryContexts(db.listMaps(), undefined, db);
    const ids = contexts.map((item) => item.id);
    const briefs = buildRetrievalBriefs(contexts);
    expect(briefs[0].brief).toContain("汇报给 CTO");
    expect(briefs[0].brief).not.toContain("## §1");

    const broad = buildAnswerContext({
      contexts,
      selectedIds: ids,
      question: "有哪些岗位",
      briefs,
    });
    expect(broad).toContain("岗位：增长分析师");
    expect(broad).not.toContain("## §1");
    expect(broad).not.toContain("id:");

    const focused = buildAnswerContext({
      contexts,
      selectedIds: ids,
      question: "增长分析师的职责是什么？",
      briefs,
      deepReadTopN: 2,
    });
    expect(focused.match(/^## §3/gm)).toHaveLength(2);
    expect(focused).not.toContain("id:");
    db.close();
  });

  it("keeps reordered selected ids as deep-read priority", () => {
    const db = makeDb();
    const names = ["增长分析师", "法务专员", "产品运营"];
    const maps = new Map<string, string>();
    names.forEach((name) => {
      const map = db.createMap({ jobName: name });
      saveGraphAsVersion(db, map.id, graph(name));
      maps.set(name, map.id);
    });
    const contexts = buildLibraryContexts(db.listMaps(), undefined, db);
    const productId = contexts.find((item) => item.name === "产品运营")!.id;
    const otherIds = contexts
      .filter((item) => item.id !== productId)
      .map((item) => item.id);
    const briefs = buildRetrievalBriefs(contexts);
    const reordered = [productId, ...otherIds];
    const focused = buildAnswerContext({
      contexts,
      selectedIds: reordered,
      question: "产品运营的职责是什么？",
      briefs,
      deepReadTopN: 1,
    });
    const firstDeep = focused.slice(0, focused.indexOf("## §3"));
    expect(firstDeep).toContain("岗位：产品运营");
    expect(focused.match(/^## §3/gm)).toHaveLength(1);
    db.close();
  });
});
