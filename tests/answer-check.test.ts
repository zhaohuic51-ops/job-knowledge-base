import { describe, expect, it } from "vitest";
import {
  extractAnswerCheckKeywords,
  hasEnoughNumberedAnswers,
  missingQuestionNumbers,
  needsAnswerRecheck,
} from "@/lib/answer-check";

describe("answer check", () => {
  it("extracts mentioned job names and feature words", () => {
    const keywords = extractAnswerCheckKeywords(
      "产品经理的汇报关系是什么？",
      "",
      ["产品经理", "直播运营"],
    );
    expect(keywords).toContain("产品经理");
    expect(keywords).toContain("汇报");
    expect(keywords).not.toContain("直播运营");
  });

  it("rechecks when answer says missing but context has the keyword", () => {
    expect(
      needsAnswerRecheck({
        answer: "岗位库中没有写明汇报关系。",
        keywords: ["产品经理", "汇报"],
        context: "组织汇报关系：汇报给ccc",
      }),
    ).toBe(true);
  });

  it("does not recheck when answer is positive or context lacks keywords", () => {
    expect(
      needsAnswerRecheck({
        answer: "该岗位汇报给ccc。",
        keywords: ["汇报"],
        context: "组织汇报关系：汇报给ccc",
      }),
    ).toBe(false);
    expect(
      needsAnswerRecheck({
        answer: "岗位库中没有该信息。",
        keywords: ["直播运营"],
        context: "岗位库中只有产品运营",
      }),
    ).toBe(false);
  });

  it("detects missing numbered answers", () => {
    const questions = ["直播运营薪资多少？", "原神代肝汇报给谁？"];
    expect(
      hasEnoughNumberedAnswers(
        questions,
        "1. 直播运营薪资未记录。\n2. 原神代肝汇报给大B。",
      ),
    ).toBe(true);
    expect(missingQuestionNumbers(questions, "1. 直播运营薪资未记录。")).toEqual([
      2,
    ]);
    expect(hasEnoughNumberedAnswers(questions, "没有编号的回答")).toBe(false);
  });

});
