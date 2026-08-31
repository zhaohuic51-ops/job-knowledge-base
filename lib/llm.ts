import OpenAI from "openai";
import type { AppDb } from "@/lib/db";
import type { ChatMessage } from "@/lib/prompts";
import {
  FIXED_BASE_URL,
  FIXED_MODEL,
  getStoredApiKey,
} from "@/lib/settings";
import { estimateTokens } from "@/lib/usage";

export interface ModelConfig {
  model: string;
  baseURL: string;
  apiKey: string;
}

export interface ChatLLM {
  streamText(input: {
    messages: ChatMessage[];
    model: string;
    onText?: (delta: string) => void;
  }): Promise<string>;
}

export function getModelConfig(
  db: AppDb,
  accountId = "default",
): ModelConfig {
  return {
    model: FIXED_MODEL,
    baseURL: FIXED_BASE_URL,
    apiKey:
      getStoredApiKey(db, accountId) ??
      process.env.DEFAULT_API_KEY ??
      "",
  };
}

export async function consumeOpenAIStream(
  stream: AsyncIterable<unknown>,
  onText?: (delta: string) => void,
  usage?: { inputTokens: number; outputTokens: number },
): Promise<string> {
  let full = "";
  for await (const chunk of stream as AsyncIterable<{
    choices?: Array<{ delta?: { content?: string | null } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  }>) {
    const delta = chunk.choices?.[0]?.delta?.content ?? "";
    if (delta) {
      full += delta;
      onText?.(delta);
    }
    if (usage && chunk.usage) {
      if (chunk.usage.prompt_tokens) {
        usage.inputTokens = chunk.usage.prompt_tokens;
      }
      if (chunk.usage.completion_tokens) {
        usage.outputTokens = chunk.usage.completion_tokens;
      }
    }
  }
  return full;
}

export class OpenAIChatLLM implements ChatLLM {
  private readonly client: OpenAI;
  totalUsage = { inputTokens: 0, outputTokens: 0 };

  constructor(config: ModelConfig) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
    });
  }

  resetUsage() {
    this.totalUsage = { inputTokens: 0, outputTokens: 0 };
  }

  async streamText(input: {
    messages: ChatMessage[];
    model: string;
    onText?: (delta: string) => void;
  }): Promise<string> {
    const stream = await this.client.chat.completions.create(
      {
        model: input.model,
        messages: input.messages,
        stream: true,
        stream_options: { include_usage: true },
        thinking: { type: "disabled" },
      } as OpenAI.Chat.ChatCompletionCreateParamsStreaming & {
        thinking: { type: "disabled" };
      },
    );
    const usage = { inputTokens: 0, outputTokens: 0 };
    const content = await consumeOpenAIStream(stream, input.onText, usage);
    const inputText = JSON.stringify(input.messages);
    this.totalUsage.inputTokens +=
      usage.inputTokens || estimateTokens(inputText);
    this.totalUsage.outputTokens +=
      usage.outputTokens || estimateTokens(content);
    return content;
  }
}
