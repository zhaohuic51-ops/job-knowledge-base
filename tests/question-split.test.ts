import { describe, expect, it } from "vitest";
import {
  formatQuestionList,
  needsQuestionSplit,
  parseQuestionList,
} from "@/lib/question-split";

describe("question split", () => {
  it("detects multiple independent questions", () => {
    expect(needsQuestionSplit("直播运营薪资多少？原神代肝汇报给谁？")).toBe(
      true,
    );
    expect(needsQuestionSplit("直播运营薪资多少？另外原神代肝呢")).toBe(
      true,
    );
    expect(
      needsQuestionSplit("直播运营和原神代肝的薪资区别是什么？"),
    ).toBe(false);
  });

  it("parses LLM question list and falls back safely", () => {
    expect(
      parseQuestionList(
        '```json\n{"questions":["直播运营薪资多少？","原神代肝汇报给谁？"]}\n```',
        "兜底",
      ),
    ).toEqual(["直播运营薪资多少？", "原神代肝汇报给谁？"]);
    expect(parseQuestionList("不是JSON", "兜底")).toEqual(["兜底"]);
  });

  it("formats numbered question list", () => {
    expect(formatQuestionList(["直播运营薪资多少？", "原神代肝汇报给谁？"])).toBe(
      "1. 直播运营薪资多少？\n2. 原神代肝汇报给谁？",
    );
  });
});
