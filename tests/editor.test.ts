import { describe, expect, it } from "vitest";
import {
  applySnapshotToFields,
  collectPending,
  diffSnapshots,
  fieldsToSnapshot,
  graphFromVersionData,
  graphToFields,
  groupFieldsBySection,
  mergeSnapshotFields,
  normalizeSnapshot,
  snapshotToFields,
} from "@/lib/editor";
import type { JobGraph } from "@/lib/schema";

function graph(): JobGraph {
  return {
    meta: { jobName: "产品运营" },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: {
          positioning: { text: "推动增长", source: "material" },
          fixedDuties: ["活动策划", "用户分层"],
        },
      },
      s2: {
        role: "company",
        source: "interview",
        data: { org: { text: "", source: "pending" } },
      },
      s3: { role: "chain", source: "ai_inferred", data: { chain: [] } },
      s4: { role: "screening", source: "mixed", data: {} },
      s5: { role: "source_info", source: "user_input", data: {} },
      s6: { role: "ai_context", source: "generated", data: {} },
    },
  };
}

describe("editor", () => {
  it("flattens graph fields with stable eids", () => {
    const fields = graphToFields(graph());
    expect(fields).toHaveLength(3);
    expect(fields[0].eid).toBe("e0");
    expect(fields[0].source).toBe("material");
    expect(fields[1].fid).toBe("s1::fixedDuties::0");
    expect(fields[1].text).toContain("活动策划");
    expect(fields[1].text).toContain("用户分层");
  });

  it("flattens nested section objects into editable fields", () => {
    const nestedGraph: JobGraph = {
      meta: { jobName: "测试" },
      sections: {
        ...graph().sections,
        s1: {
          ...graph().sections.s1,
          data: {
            岗位定位: {
              核心定位: "核心定位内容",
              组织位置: "组织位置内容",
            },
          },
        },
      },
    };
    const fields = graphToFields(nestedGraph);
    expect(fields.some((field) => field.text === "核心定位内容")).toBe(true);
    expect(fields.some((field) => field.text === "组织位置内容")).toBe(true);
  });

  it("collects pending and empty fields", () => {
    const pending = collectPending(graphToFields(graph()));
    expect(pending).toHaveLength(1);
    expect(pending[0].key).toBe("org");
  });

  it("excludes s6 fixed content from pending", () => {
    const fields = graphToFields(graph());
    fields.push({
      section: "s6",
      key: "context_document",
      eid: "s6_context",
      fid: "s6::context_document::0",
      text: "",
      label: "AI 上下文文档",
    });
    const pending = collectPending(fields);
    expect(pending).toHaveLength(1);
    expect(pending[0].key).toBe("org");
  });

  it("marks fields whose text contains pending markers", () => {
    const fields = graphToFields(graph());
    fields.push({
      section: "s3",
      key: "businessScenario",
      eid: "e9",
      fid: "s3::businessScenario::0",
      text: "业务模式：代肝服务\n服务对象：待确认（推测为原神玩家）",
      source: "material",
    });
    const pending = collectPending(fields);
    expect(pending.some((field) => field.eid === "e9")).toBe(true);
  });

  it("normalizes boolean-like generated text", () => {
    const normalized = normalizeSnapshot({
      e0: {
        html: "加分项：深渊满星或高练度账号：true",
        text: "加分项：深渊满星或高练度账号：true",
        section: "s4",
        key: "screeningBonus",
        label: "加分项",
      },
    });
    const entry = normalized.e0;
    const text = typeof entry === "string" ? entry : entry.text;
    expect(text).toContain("加分项：深渊满星或高练度账号");
    expect(text).not.toContain("：是");
    expect(text).not.toContain("true");
  });

  it("groups editable fields by section", () => {
    const groups = groupFieldsBySection(graphToFields(graph()), [
      "s1",
      "s2",
      "s3",
    ]);
    expect(groups.s1).toHaveLength(2);
    expect(groups.s2).toHaveLength(1);
    expect(groups.s3).toHaveLength(0);
  });

  it("round-trips snapshot fields", () => {
    const fields = graphToFields(graph());
    const snapshot = fieldsToSnapshot(fields);
    const restored = snapshotToFields(snapshot);
    expect(restored[0].text).toBe("推动增长");
  });

  it("applies saved snapshot text to fields", () => {
    const fields = graphToFields(graph());
    const updated = applySnapshotToFields(fields, {
      e0: { html: "新的定位", text: "新的定位" },
    });
    expect(updated[0].text).toBe("新的定位");
  });

  it("merges custom snapshot fields with section metadata", () => {
    const fields = graphToFields(graph());
    const merged = mergeSnapshotFields(fields, {
      custom_1: {
        html: "x",
        text: "x",
        section: "s1",
        label: "新增要点",
      },
    });
    expect(merged).toHaveLength(4);
    expect(merged.find((field) => field.eid === "custom_1")?.label).toBe(
      "新增要点",
    );
  });

  it("diffs snapshots", () => {
    const before = { e0: { html: "a", text: "a" } };
    const after = { e0: { html: "b", text: "b" }, e1: { html: "c", text: "c" } };
    const changes = diffSnapshots(before, after);
    expect(changes).toHaveLength(2);
  });

  it("extracts graph from version data", () => {
    const data = { __graph: graph(), e0: { html: "x", text: "x" } };
    expect(graphFromVersionData(data)?.meta.jobName).toBe("产品运营");
  });
});
