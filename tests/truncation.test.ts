import { describe, expect, it } from "vitest";
import { isLikelyTruncated } from "@/lib/truncation";

describe("truncation", () => {
  it("detects connector-ended text", () => {
    expect(
      isLikelyTruncated("负责NLP算法研发，包括文本理解、对话系统、知识图谱、"),
    ).toBe(true);
    expect(
      isLikelyTruncated("负责NLP算法研发，包括文本理解、对话系统、知识图谱。"),
    ).toBe(false);
  });

  it("detects long text without ending punctuation", () => {
    expect(
      isLikelyTruncated(
        "这里是一段非常长的内容，从头到尾都没有任何结束标点，用户看起来就像话说到一半突然停住",
      ),
    ).toBe(true);
  });

  it("does not flag short or intentional values", () => {
    expect(isLikelyTruncated("无")).toBe(false);
    expect(isLikelyTruncated("远程")).toBe(false);
    expect(isLikelyTruncated("Hive")).toBe(false);
  });
});
