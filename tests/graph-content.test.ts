import { describe, expect, it } from "vitest";
import {
  industrySectionsMarkdown,
  normalizeGraphConsistency,
} from "@/lib/graph-content";
import type { JobGraph } from "@/lib/schema";

function graph(): JobGraph {
  return {
    meta: { jobName: "嵌入式开发工程师", company: "示例公司", department: "" },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: { positioning: { text: "行业定位", source: "template" } },
      },
      s2: {
        role: "chain",
        source: "ai_inferred",
        data: { relatedRoles: { text: "AI算法工程师", source: "ai_inferred" } },
      },
      s3: {
        role: "company",
        source: "interview",
        data: {
          "公司名称": { text: "待确认", source: "pending" },
          "所属部门": { text: "研发中心", source: "material" },
        },
      },
      s4: {
        role: "screening",
        source: "mixed",
        data: { jdRequirements: { text: "本科以上", source: "material" } },
      },
      s5: {
        role: "source_info",
        source: "user_input",
        data: { infoSource: { text: "访谈", source: "material" } },
      },
      s6: {
        role: "ai_context",
        source: "generated",
        data: { context: { text: "上下文", source: "generated" } },
      },
    },
  };
}

describe("graph content", () => {
  it("normalizes meta and section company/department consistency", () => {
    const normalized = normalizeGraphConsistency(graph());
    expect(normalized.meta.company).toBe("示例公司");
    expect(
      (normalized.sections.s3.data["公司名称"] as { text: string }).text,
    ).toBe("示例公司");
    expect(normalized.meta.department).toBe("研发中心");
  });

  it("extracts industry sections separately from company sections", () => {
    const reference = industrySectionsMarkdown(graph());
    expect(reference).toContain("§1 岗位全景信息");
    expect(reference).toContain("§2 岗位链路区分");
    expect(reference).not.toContain("§3 公司本岗位详情");
  });
});
