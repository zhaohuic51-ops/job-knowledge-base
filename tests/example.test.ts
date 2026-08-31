import { describe, expect, it } from "vitest";
import { EXAMPLE_JOB_NAME, loadExampleGraph } from "@/lib/example";

describe("example graph", () => {
  it("loads a complete six-section example", () => {
    const graph = loadExampleGraph();
    expect(graph.meta.jobName).toBe(EXAMPLE_JOB_NAME);
    expect(graph.meta.company).toBe("666");
    expect(Object.keys(graph.sections)).toEqual([
      "s1",
      "s2",
      "s3",
      "s4",
      "s5",
      "s6",
    ]);
    expect(Object.keys(graph.sections.s1.data).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(graph.sections.s3.data).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(graph.sections.s4.data).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(graph.sections.s5.data).length).toBeGreaterThanOrEqual(3);
  });

  it("contains no pending placeholders and keeps the original JD", () => {
    const graph = loadExampleGraph();
    const text = JSON.stringify(graph);
    expect(text).not.toContain("待确认");
    expect(text).not.toContain("待完善");
    expect(text).toContain("岗位名称：原神代肝（兼职/全职）");
  });
});
