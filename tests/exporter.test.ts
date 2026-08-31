import { describe, expect, it } from "vitest";
import type { MapRecord } from "@/lib/db";
import type { JobGraph } from "@/lib/schema";
import {
  applySnapshotToGraph,
  buildHtmlExport,
  buildJsonExport,
  graphToMarkdown,
  jsonToGraph,
} from "@/lib/exporter";

function graph(): JobGraph {
  return {
    meta: { jobName: "产品运营", company: "示例公司", department: "增长运营部门" },
    sections: {
      s1: { role: "industry", source: "template", data: { positioning: { text: "推动增长", source: "material" } } },
      s2: { role: "company", source: "interview", data: { org: { text: "汇报给 CTO", source: "material" } } },
      s3: { role: "chain", source: "ai_inferred", data: { chain: ["商业分析", "产品运营"] } },
      s4: { role: "screening", source: "mixed", data: { screening: { text: "本科以上", source: "pending" } } },
      s5: { role: "source_info", source: "user_input", data: { infoSource: "访谈" } },
      s6: { role: "ai_context", source: "generated", data: { context: "上下文" } },
    },
  };
}

function map(): MapRecord {
  return {
    id: "m1",
    job_name: "产品运营",
    company: "示例公司",
    department: "增长运营部门",
    namespace: "eeo_product_ops",
    status: "draft",
    created_at: "2026-08-10",
    updated_at: "2026-08-10",
  };
}

describe("exporter", () => {
  it("generates markdown with six sections", () => {
    const md = graphToMarkdown(graph());
    expect(md).toContain("产品运营");
    expect(md).toContain("§1 岗位全景信息");
    expect(md).toContain("§6 AI 上下文文档（使用说明）");
    expect(md).toContain("确认加载");
    expect(md).toContain("不编造");
    expect(
      md.indexOf("§6 AI 上下文文档（使用说明）"),
    ).toBeGreaterThan(md.indexOf("§5 信息来源与更新说明"));
    expect(md).toContain("**END**");
    expect(md).toContain("推动增长");
  });

  it("exports and imports JSON", () => {
    const json = buildJsonExport(graph());
    const restored = jsonToGraph(json);
    expect(restored.meta.jobName).toBe("产品运营");
  });

  it("restores edited snapshot content when importing JSON", () => {
    const json = buildJsonExport(graph(), {
      e0: {
        html: "编辑后的定位",
        text: "编辑后的定位",
        section: "s1",
        key: "positioning",
        label: "核心定位",
      },
    });
    const restored = jsonToGraph(json);
    expect(JSON.stringify(restored)).toContain("编辑后的定位");
  });

  it("generates markdown from the edited snapshot", () => {
    const md = graphToMarkdown(
      applySnapshotToGraph(graph(), {
        e0: {
          html: "编辑后的定位",
          text: "编辑后的定位",
          section: "s1",
          key: "positioning",
          label: "核心定位",
        },
      }),
    );
    expect(md).toContain("编辑后的定位");
    expect(md).not.toContain("推动增长");
  });

  it("builds html with injected versions and anchor", () => {
    const html = buildHtmlExport(map(), graph());
    expect(html).toContain("EMBEDDED_VERSIONS");
    expect(html).toContain("%%VERSION_INJECTION%%");
    expect(html).toContain("eeo_product_ops_");
    expect(html).toContain("推动增长");
    expect(html).toContain("汇报给 CTO");
    expect(html).not.toContain(
      '<h1 class="editable-block" contenteditable="true">数据分析师</h1>',
    );
    expect(html).toContain("开启编辑");
    expect(html).toContain('id="versionList"');
    expect(html).toContain("md-protocol-box");
    expect(html).toContain("复制全文");
    expect(html).toContain("下载 .md 文件");
    expect(html).not.toContain("从页面内容重新生成");
    expect(html).toContain("导出 HTML 后点击「下载 .md 文档」");
  });

  it("builds html from the current editable snapshot", () => {
    const html = buildHtmlExport(map(), graph(), {
      e0: {
        html: "编辑后的定位",
        text: "编辑后的定位",
        section: "s1",
        key: "positioning",
        label: "核心定位",
      },
    });
    expect(html).toContain("编辑后的定位");
    expect(html).not.toContain("推动增长");
  });
});
