import { describe, expect, it } from "vitest";
import {
  extractPeopleFromContexts,
  extractPersonSnippets,
  extractStructuredEntityMap,
  findStructuredEntityHits,
  idsContainingPeople,
  peopleMentionedInSearch,
} from "@/lib/entity-search";
import type { LibraryContext } from "@/lib/library-retrieval";

function context(id: string, name: string, markdown: string): LibraryContext {
  return {
    id,
    name,
    markdown,
    referenceMarkdown: "",
    graph: {
      meta: { jobName: name },
      sections: {
        s1: { role: "industry", source: "template", data: {} },
        s2: { role: "chain", source: "ai_inferred", data: {} },
        s3: { role: "company", source: "interview", data: {} },
        s4: { role: "screening", source: "mixed", data: {} },
        s5: { role: "source_info", source: "user_input", data: {} },
        s6: { role: "ai_context", source: "generated", data: {} },
      },
    },
    versionId: "",
  };
}

describe("entity search", () => {
  it("extracts people from reporting relations", () => {
    const contexts = [
      context(
        "a",
        "原神代肝",
        "代肝直接向大B汇报，大B再向ccc汇报。",
      ),
      context("b", "产品经理", "组织汇报关系：汇报给ccc"),
    ];
    const people = extractPeopleFromContexts(contexts);
    expect(people).toContain("大B");
    expect(people).toContain("ccc");
  });

  it("extracts people from leader/owner/reporting-object wording", () => {
    const contexts = [
      context("a", "内容运营", "汇报对象：李总"),
      context("b", "直播运营", "团队负责人：王姐"),
      context("c", "AI算法工程师", "上级：陈博士"),
    ];
    const people = extractPeopleFromContexts(contexts);
    expect(people).toContain("李总");
    expect(people).toContain("王姐");
    expect(people).toContain("陈博士");
  });

  it("finds people mentioned in question or history", () => {
    expect(peopleMentionedInSearch("CCC 是", ["ccc", "大B"])).toEqual(["ccc"]);
    expect(peopleMentionedInSearch("在知识库里找出他的信息", ["ccc"])).toEqual(
      [],
    );
  });

  it("returns all contexts mentioning a person", () => {
    const contexts = [
      context("a", "原神代肝", "大B再向ccc汇报"),
      context("b", "产品经理", "汇报给ccc"),
      context("c", "直播运营", "汇报给CTO"),
    ];
    expect(idsContainingPeople(contexts, ["ccc"])).toEqual(["a", "b"]);
  });

  it("extracts original snippets mentioning a person", () => {
    const contexts = [
      context("a", "原神代肝", "代肝直接向大B汇报，大B再向ccc汇报。"),
    ];
    const snippets = extractPersonSnippets(contexts, ["ccc"]);
    expect(snippets.length).toBeGreaterThan(0);
    expect(snippets[0]).toContain("ccc");
    expect(snippets[0]).toContain("汇报");
  });

  it("extracts and matches structured entities", () => {
    const contexts = [
      {
        ...context("a", "原神代肝", "远程代肝服务"),
        graph: {
          meta: { jobName: "原神代肝", company: "666", department: "代肝部门" },
          sections: {
            s1: {
              role: "industry",
              source: "template",
              data: {
                "工作地点": { text: "远程", source: "material" },
                "结算方式": { text: "按单结算 / 周结 / 月结", source: "material" },
                "排班要求": { text: "晚上7点到12点", source: "material" },
              },
            },
            s2: { role: "chain", source: "ai_inferred", data: {} },
            s3: { role: "company", source: "interview", data: {} },
            s4: { role: "screening", source: "mixed", data: {} },
            s5: { role: "source_info", source: "user_input", data: {} },
            s6: { role: "ai_context", source: "generated", data: {} },
          },
        },
      },
    ] as LibraryContext[];
    const map = extractStructuredEntityMap(contexts);
    expect(map.has("666")).toBe(true);
    expect(map.has("代肝部门")).toBe(true);
    expect(map.has("远程")).toBe(true);
    expect(map.has("按单结算")).toBe(true);

    const hits = findStructuredEntityHits(
      contexts,
      "哪些岗位是远程，按单结算？",
      map,
    );
    expect(hits.ids).toEqual(["a"]);
    expect(hits.snippets.length).toBeGreaterThan(0);
  });
});
