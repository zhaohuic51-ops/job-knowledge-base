import { describe, expect, it } from "vitest";
import {
  countSources,
  ensureSourceMarkers,
  generateGraph,
  parseGraph,
} from "@/lib/generator";
import type { ChatLLM } from "@/lib/llm";

function graphJson() {
  return JSON.stringify({
    meta: { jobName: "产品运营", company: "示例公司", department: "增长运营部门" },
    sections: {
      s1: { role: "industry", source: "template", data: { positioning: { text: "推动增长" } } },
      s2: { role: "company", source: "interview", data: { org: { text: "汇报给 CTO" } } },
      s3: { role: "chain", source: "ai_inferred", data: { chain: [] } },
      s4: { role: "screening", source: "mixed", data: { screening: { text: "本科以上" } } },
      s5: { role: "source_info", source: "user_input", data: { infoSource: { text: "访谈" } } },
      s6: { role: "ai_context", source: "generated", data: { context: "context" } },
    },
  });
}

class FakeLLM implements ChatLLM {
  private call = 0;
  constructor(
    private readonly replies: string[],
    private readonly errorAfter?: number,
  ) {}

  async streamText(): Promise<string> {
    this.call += 1;
    if (this.errorAfter && this.call > this.errorAfter) {
      return this.replies[this.replies.length - 1];
    }
    return this.replies[Math.min(this.call - 1, this.replies.length - 1)];
  }
}

describe("generator", () => {
  it("parses and validates graph JSON", () => {
    const graph = parseGraph(graphJson());
    expect(graph.meta.jobName).toBe("产品运营");
    expect(graph.sections.s4.source).toBe("mixed");
  });

  it("marks fields without source as pending", () => {
    const graph = ensureSourceMarkers(parseGraph(graphJson()));
    const counts = countSources(graph);
    expect(counts.pending).toBeGreaterThan(0);
    expect(counts.aiInferred).toBe(0);
  });

  it("generates and retries invalid output", async () => {
    const llm = new FakeLLM(["not json", graphJson()]);
    const result = await generateGraph({
      jobName: "产品运营",
      company: "示例公司",
      department: "增长运营部门",
      sequence: "operations",
      collected: { positioning: "推动增长" },
      llm,
      model: "fake",
    });
    expect(result.graph.meta.jobName).toBe("产品运营");
  });
});
