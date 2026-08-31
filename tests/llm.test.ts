import { describe, expect, it } from "vitest";
import { consumeOpenAIStream } from "@/lib/llm";

async function* fakeStream() {
  yield { choices: [{ delta: { content: "你" } }] };
  yield { choices: [{ delta: { content: "好" } }] };
  yield { choices: [{ delta: {} }] };
}

describe("llm", () => {
  it("consumes an OpenAI stream and concatenates deltas", async () => {
    const deltas: string[] = [];
    const full = await consumeOpenAIStream(fakeStream(), (d) => deltas.push(d));
    expect(full).toBe("你好");
    expect(deltas).toEqual(["你", "好"]);
  });
});
