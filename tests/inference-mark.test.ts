import { describe, expect, it } from "vitest";
import { markInferredCompanyFields } from "@/lib/inference-mark";
import type { JobGraph } from "@/lib/schema";

function graph(): JobGraph {
  return {
    meta: { jobName: "产品运营", company: "示例公司", department: "" },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: { positioning: { text: "行业通用定位", source: "template" } },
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
          org: { text: "向技术总监汇报", source: "material" },
          scenario: { text: "增长业务", source: "material" },
        },
      },
      s4: {
        role: "screening",
        source: "mixed",
        data: { screeningHard: { text: "本科以上", source: "material" } },
      },
      s5: {
        role: "source_info",
        source: "user_input",
        data: { infoSource: { text: "访谈", source: "material" } },
      },
      s6: {
        role: "ai_context",
        source: "generated",
        data: { context: "context" },
      },
    },
  };
}

describe("inference mark", () => {
  it("marks unknown company-specific fields as pending inference", () => {
    const marked = markInferredCompanyFields(graph(), ["增长业务"]);
    const org = marked.sections.s3.data.org as {
      text: string;
      source: string;
    };
    expect(org.text).toContain("待确认：AI 推断");
    expect(org.source).toBe("ai_inferred");
    expect(
      (marked.sections.s3.data.scenario as { text: string }).text,
    ).not.toContain("待确认");
  });

  it("does not mark fields found in user materials", () => {
    const marked = markInferredCompanyFields(graph(), [
      "增长业务",
      "向技术总监汇报",
    ]);
    const org = marked.sections.s3.data.org as { text: string };
    expect(org.text).not.toContain("待确认");
  });

  it("does not mark paraphrased fields backed by user materials", () => {
    const g = graph();
    g.sections.s3.data.workBase = {
      text: "团队现有三人，一人负责接单和客服，两人负责代肝；已有客户微信群、排班表、原神账号、微信、截图工具等资源，客户资源充足",
      source: "material",
    };
    const marked = markInferredCompanyFields(g, [
      "目前团队共三人，一人负责接单和客服，两人负责代肝",
      "客户微信群、排班表、原神账号、微信、截图工具，客户资源充足",
    ]);
    const field = marked.sections.s3.data.workBase as { text: string };
    expect(field.text).not.toContain("待确认");
  });

  it("still marks fields with substantial AI-generated content", () => {
    const g = graph();
    g.sections.s3.data.valuePain = {
      text: "岗位价值在于保障订单按时高质量完成，提升客户满意度；痛点是质量不稳定、旺季人手不足",
      source: "material",
    };
    const marked = markInferredCompanyFields(g, ["质量不稳定、旺季人手不足"]);
    const field = marked.sections.s3.data.valuePain as {
      text: string;
      source: string;
    };
    expect(field.text).toContain("待确认：AI 推断");
    expect(field.source).toBe("ai_inferred");
  });
});
