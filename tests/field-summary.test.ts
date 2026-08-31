import { describe, expect, it } from "vitest";
import {
  buildFieldSummary,
  detectFieldFilterMode,
  extractFieldKey,
  extractFieldKeys,
} from "@/lib/field-summary";
import type { LibraryContext } from "@/lib/library-retrieval";

function context(
  id: string,
  name: string,
  extraS3: Record<string, unknown> = {},
): LibraryContext {
  return {
    id,
    name,
    markdown: "",
    referenceMarkdown: "",
    graph: {
      meta: { jobName: name },
      sections: {
        s1: { role: "industry", source: "template", data: {} },
        s2: { role: "chain", source: "ai_inferred", data: {} },
        s3: {
          role: "company",
          source: "interview",
          data: {
            "结算方式": {
              text: "按单结算 / 周结",
              source: "material",
              label: "结算方式",
            },
            ...extraS3,
          },
        },
        s4: { role: "screening", source: "mixed", data: {} },
        s5: { role: "source_info", source: "user_input", data: {} },
        s6: { role: "ai_context", source: "generated", data: {} },
      },
    },
    versionId: "",
  };
}

describe("field summary", () => {
  it("detects field intent", () => {
    expect(extractFieldKey("哪些岗位按单结算？")).toBe("薪资/结算");
    expect(extractFieldKey("汇报对象是什么？")).toBe("汇报关系");
    expect(extractFieldKey("AI算法和BSP哪个更赚钱？")).toBe("薪资/结算");
    expect(extractFieldKeys("业务场景和岗位价值是什么？")).toEqual(
      expect.arrayContaining(["业务场景", "岗位价值/痛点"]),
    );
  });

  it("builds filled field summary without text truncation", () => {
    const summary = buildFieldSummary(
      [context("a", "原神代肝")],
      "薪资/结算",
      "filled",
    );
    expect(summary).toContain("按单结算 / 周结");
    expect(summary).toContain("原神代肝");
  });

  it("builds business scenario summary from nested field", () => {
    const summary = buildFieldSummary(
      [
        context("a", "AI算法工程师", {
          "业务场景": {
            text: "教育AI方案落地",
            source: "material",
            label: "业务场景",
          },
        }),
      ],
      "业务场景",
    );
    expect(summary).toContain("教育AI方案落地");
  });

  it("detects filled and pending filter modes", () => {
    expect(detectFieldFilterMode("哪些岗写了汇报线")).toBe("filled");
    expect(detectFieldFilterMode("哪些岗位没有写汇报线")).toBe("pending");
    expect(detectFieldFilterMode("哪些岗位职责没写")).toBe("pending");
    expect(detectFieldFilterMode("哪些岗位薪资待确认")).toBe("pending");
    expect(detectFieldFilterMode("有没有岗位按单结算")).toBe("filled");
  });
});
