import { describe, expect, it } from "vitest";
import {
  ensureSourceLine,
  stripInvalidSources,
} from "@/lib/source-check";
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

describe("source check", () => {
  it("removes source names that are not in the current context", () => {
    const contexts = [context("a", "BSP开发工程师")];
    const cleaned = stripInvalidSources(
      "这是回答。\n信息来源：BSP开发工程师、直播运营",
      contexts,
    );
    expect(cleaned).toContain("信息来源：BSP开发工程师");
    expect(cleaned).not.toContain("直播运营");
  });

  it("removes generic system-stat source when no job matches", () => {
    const cleaned = stripInvalidSources(
      "这是统计结果。\n信息来源：岗位知识库系统统计",
      [context("a", "BSP开发工程师")],
    );
    expect(cleaned).not.toContain("信息来源");
  });

  it("appends source line when missing", () => {
    const withSource = ensureSourceLine("这是回答。", [
      context("a", "BSP开发工程师"),
      context("b", "AI算法工程师"),
    ]);
    expect(withSource).toContain("信息来源：BSP开发工程师、AI算法工程师");
  });
});
