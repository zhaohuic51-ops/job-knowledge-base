import { describe, expect, it } from "vitest";
import { jobGraphSchema, parseJobGraphText } from "@/lib/schema";

function validGraph() {
  return {
    meta: { jobName: "产品运营", company: "示例公司" },
    sections: {
      s1: { role: "industry", source: "template", data: {} },
      s2: { role: "company", source: "interview", data: {} },
      s3: { role: "chain", source: "ai_inferred", data: {} },
      s4: { role: "screening", source: "mixed", data: {} },
      s5: { role: "source_info", source: "user_input", data: {} },
      s6: { role: "ai_context", source: "generated", data: {} },
    },
  };
}

describe("job graph schema", () => {
  it("accepts a complete six-section graph", () => {
    expect(jobGraphSchema.parse(validGraph()).meta.jobName).toBe("产品运营");
  });

  it("rejects a graph missing a section", () => {
    const graph = validGraph() as Record<string, unknown>;
    delete (graph.sections as Record<string, unknown>).s4;
    expect(() => jobGraphSchema.parse(graph)).toThrow();
  });

  it("rejects a graph without jobName", () => {
    const graph = validGraph() as Record<string, unknown>;
    (graph.meta as Record<string, unknown>).jobName = "";
    expect(() => jobGraphSchema.parse(graph)).toThrow();
  });

  it("parses graph text safely", () => {
    expect(parseJobGraphText(JSON.stringify(validGraph()))?.meta.jobName).toBe(
      "产品运营",
    );
    expect(parseJobGraphText("not json")).toBeNull();
  });

  it("parses graph text inside markdown fences and surrounding prose", () => {
    const graph = JSON.stringify(validGraph());
    expect(
      parseJobGraphText(`好的，这是结果：\n\`\`\`json\n${graph}\n\`\`\``)
        ?.meta.jobName,
    ).toBe("产品运营");
    expect(parseJobGraphText(`说明文字 ${graph} 结尾文字`)?.meta.jobName).toBe(
      "产品运营",
    );
  });
});
