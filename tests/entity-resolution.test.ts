import { describe, expect, it } from "vitest";
import { findExplicitContextIds } from "@/lib/entity-resolution";
import type { LibraryContext } from "@/lib/library-retrieval";

function context(id: string, name: string): LibraryContext {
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
        s3: { role: "company", source: "interview", data: {} },
        s4: { role: "screening", source: "mixed", data: {} },
        s5: { role: "source_info", source: "user_input", data: {} },
        s6: { role: "ai_context", source: "generated", data: {} },
      },
    },
    versionId: "",
  };
}

describe("entity resolution", () => {
  it("matches exact job names in questions", () => {
    const contexts = [
      context("a", "AI算法工程师"),
      context("b", "嵌入式开发工程师"),
      context("c", "直播运营"),
      context("d", "产品经理"),
    ];
    expect(findExplicitContextIds("AI算法工程师怎么样", contexts)).toEqual([
      "a",
    ]);
    expect(
      findExplicitContextIds("嵌入式开发工程师和直播运营有什么区别", contexts).sort(),
    ).toEqual(["b", "c"]);
    expect(findExplicitContextIds("直播运营的薪资呢", contexts)).toEqual(["c"]);
  });
});
