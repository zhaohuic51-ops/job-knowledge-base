import type { AppDb } from "@/lib/db";

export const INPUT_PRICE_PER_1M = 2;
export const OUTPUT_PRICE_PER_1M = 8;

export function estimateCost(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * INPUT_PRICE_PER_1M +
    (outputTokens / 1_000_000) * OUTPUT_PRICE_PER_1M
  );
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3));
}

export function recordUsage(
  db: AppDb,
  input: {
    userId: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  },
) {
  db.addUsageRecord({
    user_id: input.userId,
    model: input.model,
    input_tokens: input.inputTokens,
    output_tokens: input.outputTokens,
    cost_cny: estimateCost(input.inputTokens, input.outputTokens),
  });
}
