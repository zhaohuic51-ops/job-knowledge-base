import { describe, expect, it } from "vitest";
import { sanitizeAnswer } from "@/lib/sanitize-answer";

describe("sanitize-answer", () => {
  it("removes markdown headings and bold markers", () => {
    expect(
      sanitizeAnswer("### 岗位名称\n**固定职责**：负责数据分析"),
    ).toBe("岗位名称\n固定职责：负责数据分析");
  });
});
