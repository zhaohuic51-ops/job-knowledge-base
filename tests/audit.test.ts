import { describe, expect, it } from "vitest";
import { auditGeneratedGraph } from "@/lib/audit";
import type { JobGraph } from "@/lib/schema";

function graphWithJd(jdText: string): JobGraph {
  return {
    meta: { jobName: "测试" },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: { positioning: { text: "推动增长", source: "material" } },
      },
      s2: {
        role: "chain",
        source: "ai_inferred",
        data: {},
      },
      s3: {
        role: "company",
        source: "interview",
        data: {},
      },
      s4: {
        role: "screening",
        source: "mixed",
        data: { jdRequirements: { text: jdText, source: "material" } },
      },
      s5: {
        role: "source_info",
        source: "user_input",
        data: {},
      },
      s6: {
        role: "ai_context",
        source: "generated",
        data: {},
      },
    },
  };
}

describe("audit", () => {
  it("accepts a graph whose JD comes from materials", () => {
    const result = auditGeneratedGraph(
      graphWithJd("岗位职责：负责数据分析与增长"),
      ["岗位职责：负责数据分析与增长"],
    );
    expect(result.ok).toBe(true);
  });

  it("rejects a summarized JD that does not overlap materials", () => {
    const result = auditGeneratedGraph(
      graphWithJd("负责数据相关工作"),
      ["岗位职责：负责数据分析与增长，输出周报"],
    );
    expect(result.ok).toBe(false);
    expect(result.reasons).toContain("JD 未原样采用用户材料");
  });

  it("rejects boolean placeholder values", () => {
    const graph = graphWithJd("岗位职责：负责数据分析");
    graph.sections.s3.data.screening = "true";
    const result = auditGeneratedGraph(graph, ["岗位职责：负责数据分析"]);
    expect(result.ok).toBe(false);
    expect(result.reasons).toContain("字段值包含 true/false");
  });
});
