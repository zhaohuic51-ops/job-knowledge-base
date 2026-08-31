import { NextRequest } from "next/server";
import OpenAI from "openai";
import { getDb } from "@/lib/db";
import { getModelConfig } from "@/lib/llm";
import { classifyConnectionError } from "@/lib/settings";
import { requireAccount } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    apiKey?: string;
    baseURL?: string;
    model?: string;
  };
  const db = getDb();
  const config = getModelConfig(db, auth.account.id);
  const client = new OpenAI({
    apiKey: body.apiKey || config.apiKey,
    baseURL: body.baseURL || config.baseURL,
  });
  try {
    await client.chat.completions.create(
      {
        model: body.model || config.model,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
        thinking: { type: "disabled" },
      } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming & {
        thinking: { type: "disabled" };
      },
    );
    return Response.json({ status: "available" });
  } catch (error) {
    return Response.json({ status: classifyConnectionError(error) });
  }
}
