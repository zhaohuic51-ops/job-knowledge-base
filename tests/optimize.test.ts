import { describe, expect, it } from "vitest";
import { canOptimizeField } from "@/lib/optimize";

describe("canOptimizeField", () => {
  it("allows narrative fields", () => {
    expect(
      canOptimizeField({
        section: "s3",
        key: "businessScenario",
        label: "业务场景",
      }),
    ).toBe(true);
    expect(
      canOptimizeField({ section: "s3", key: "chain", label: "chain" }),
    ).toBe(true);
  });

  it("protects precise factual fields", () => {
    expect(
      canOptimizeField({
        section: "s3",
        key: "salary",
        label: "薪资待遇",
      }),
    ).toBe(false);
    expect(
      canOptimizeField({
        section: "s3",
        key: "reportingLine",
        label: "汇报线",
      }),
    ).toBe(false);
    expect(
      canOptimizeField({
        section: "s4",
        key: "screeningHard",
        label: "筛选硬性指标",
      }),
    ).toBe(false);
    expect(
      canOptimizeField({
        section: "s4",
        key: "jdText",
        label: "岗位 JD（原始要求）",
      }),
    ).toBe(false);
  });
});
