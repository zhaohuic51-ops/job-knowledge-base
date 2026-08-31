import { describe, expect, it } from "vitest";
import {
  buildAggregatedCompletenessReport,
  buildCompletenessReport,
  buildJobInventory,
} from "@/lib/knowledge-summary";
import type { LibraryContext } from "@/lib/library-retrieval";
import type { JobGraph } from "@/lib/schema";

function context(
  name: string,
  company: string,
  sectionData: Record<string, unknown> = {},
  companyData: Record<string, unknown> = {},
  department = "",
): LibraryContext {
  const graph: JobGraph = {
    meta: { jobName: name, company, department },
    sections: {
      s1: { role: "industry", source: "template", data: sectionData },
      s2: { role: "chain", source: "ai_inferred", data: {} },
      s3: { role: "company", source: "interview", data: companyData },
      s4: { role: "screening", source: "mixed", data: {} },
      s5: { role: "source_info", source: "user_input", data: {} },
      s6: { role: "ai_context", source: "generated", data: {} },
    },
  };
  return {
    id: name,
    name,
    markdown: "",
    referenceMarkdown: "",
    graph,
    versionId: "v1",
  };
}

describe("knowledge summary", () => {
  it("lists exact job count and names", () => {
    const contexts = [
      context("直播运营", "示例公司"),
      context("原神代肝", "示例公司"),
    ];
    const inventory = buildJobInventory(contexts);
    expect(inventory).toContain("共 2 个岗位");
    expect(inventory).toContain("1. 直播运营 · 示例公司");
    expect(inventory).toContain("2. 原神代肝 · 示例公司");
  });

  it("keeps same-name jobs separate by department", () => {
    const contexts = [
      context("直播运营", "示例公司", {}, {}, "直播运营部"),
      context("直播运营", "示例公司", {}, {}, "市场部"),
    ];
    const inventory = buildJobInventory(contexts);
    expect(inventory).toContain("共 2 个岗位");
    expect(inventory).toContain("直播运营 · 示例公司 · 直播运营部");
    expect(inventory).toContain("直播运营 · 示例公司 · 市场部");
  });

  it("reports pending and empty fields instead of guessing", () => {
    const contexts = [
      context(
        "嵌入式开发工程师",
        "",
        {},
        {
          positioning: { text: "待确认", source: "pending" },
          chain: { text: "", source: "pending" },
        },
      ),
      context("直播运营", "示例公司", {
        positioning: { text: "完整内容", source: "material" },
      }),
    ];
    const report = buildCompletenessReport(contexts);
    expect(report).toContain("嵌入式开发工程师");
    expect(report).toContain("公司");
    expect(report).toContain("部门");
    expect(report).toContain("positioning");
    expect(report).toContain("chain（空）");
    expect(report).toContain("空章节 S3、S4、S5");
    expect(report).toContain("直播运营 · 示例公司：待完善");
  });

  it("separates company-specific AI inference from missing fields", () => {
    const contexts = [
      context(
        "测试岗位",
        "",
        {},
        {
          businessScenario: {
            text: "教育AI方向",
            source: "ai_inferred",
          },
          reportingLine: {
            text: "待确认",
            source: "pending",
          },
        },
      ),
    ];
    const report = buildCompletenessReport(contexts);
    expect(report).toContain("AI 推断待确认 1 项（businessScenario）");
    expect(report).toContain("待完善");
    expect(report).not.toContain("未检测到自动可识别的缺失项");
  });

  it("aggregates global completeness by field", () => {
    const contexts = [
      context(
        "嵌入式开发工程师",
        "",
        {},
        { businessScenario: { text: "待确认", source: "pending" } },
      ),
      context(
        "直播运营",
        "",
        {},
        { businessScenario: { text: "待确认", source: "pending" } },
      ),
    ];
    const report = buildAggregatedCompletenessReport(contexts);
    expect(report).toContain("businessScenario");
    expect(report).toContain("嵌入式开发工程师");
    expect(report).toContain("直播运营");
  });

  it("keeps truncation hints out of the user-facing report", () => {
    const contexts = [
      context(
        "截断岗",
        "",
        {},
        {
          "业务场景": {
            text: "负责NLP算法研发，包括文本理解、对话系统、知识图谱、",
            source: "material",
            label: "业务场景",
          },
        },
      ),
    ];
    const report = buildCompletenessReport(contexts);
    expect(report).not.toContain("疑似截断");
  });
});
