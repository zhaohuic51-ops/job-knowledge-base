import { describe, expect, it } from "vitest";
import { buildDutySummary } from "@/lib/duty-summary";
import type { LibraryContext } from "@/lib/library-retrieval";

function context(
  id: string,
  name: string,
  jd: string,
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
        s3: { role: "company", source: "interview", data: {} },
        s4: {
          role: "screening",
          source: "mixed",
          data: {
            "岗位JD（原始要求）": {
              text: jd,
              source: "material",
              label: "岗位JD（原始要求）",
            },
          },
        },
        s5: { role: "source_info", source: "user_input", data: {} },
        s6: { role: "ai_context", source: "generated", data: {} },
      },
    },
    versionId: "",
  };
}

describe("duty summary", () => {
  it("extracts duty text from JD and ignores qualifications", () => {
    const summary = buildDutySummary([
      context(
        "a",
        "AI算法工程师",
        "1. 负责NLP算法研发。\n2. 推动教育场景落地。\n\n任职资格\n本科以上。",
      ),
      context("b", "睡眠顾问", "待确认"),
    ]);
    expect(summary).toContain("负责NLP算法研发");
    expect(summary).not.toContain("本科以上");
    expect(summary).toContain("睡眠顾问：未记录职责，待完善");
  });

  it("extracts duty from plain string JD fields", () => {
    const summary = buildDutySummary([
      context(
        "a",
        "BSP开发工程师",
        "1. 负责内核裁剪。\n2. 驱动适配。\n\n任职资格\n本科以上。",
      ),
    ]);
    expect(summary).toContain("负责内核裁剪");
    expect(summary).not.toContain("本科以上");
  });

  it("marks requirement-only JD as no duty record", () => {
    const summary = buildDutySummary([
      context(
        "a",
        "游戏代打",
        "近两个赛季达到荣耀王者或巅峰赛1800+；精通至少2个位置。",
      ),
    ]);
    expect(summary).toContain(
      "游戏代打：未记录职责，仅记录了任职要求",
    );
  });

  it("filters duty summary by filled and pending modes", () => {
    const contexts = [
      context("a", "AI算法工程师", "1. 负责NLP算法研发。"),
      context("b", "睡眠顾问", "待确认"),
    ];
    const pending = buildDutySummary(contexts, "pending");
    expect(pending).toContain("睡眠顾问");
    expect(pending).not.toContain("AI算法工程师");
    const filled = buildDutySummary(contexts, "filled");
    expect(filled).toContain("AI算法工程师");
    expect(filled).not.toContain("睡眠顾问");
  });
});
