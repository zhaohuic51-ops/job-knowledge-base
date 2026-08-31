import { describe, expect, it } from "vitest";
import { estimateCost } from "@/lib/usage";

describe("usage", () => {
  it("estimates cost from tokens", () => {
    expect(estimateCost(1_000_000, 0)).toBe(2);
    expect(estimateCost(0, 1_000_000)).toBe(8);
  });
});
