import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { getModelConfig, OpenAIChatLLM } from "@/lib/llm";
import {
  runTurn,
  toAskEvent,
  toDoneEvent,
  type ChatTurnInput,
  type ChatTurnResult,
} from "@/lib/chat";
import { GraphGenerationError } from "@/lib/generator";
import { recordUsage } from "@/lib/usage";
import type { ChatMessage } from "@/lib/prompts";
import { requireAccount } from "@/lib/auth";

export const runtime = "nodejs";

function sse(payload: unknown) {
  return new Response(`data: ${JSON.stringify(payload)}\n\n`, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    jobName?: string;
    materials?: string[];
    answer?: string;
    answerKey?: string;
    answerKeys?: string[];
    finalize?: boolean;
    messages?: ChatMessage[];
    conversationId?: string;
    mapId?: string | null;
    userId?: string;
  };

  if (!body.jobName) {
    return Response.json({ error: "jobName is required" }, { status: 400 });
  }
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;

  const db = getDb();
  const userId = auth.account.id;
  if (body.mapId && !db.getMap(body.mapId, userId)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const config = getModelConfig(db, auth.account.id);
  if (!config.apiKey) {
    return Response.json(
      { error: "请先在设置页配置模型 Key" },
      { status: 400 },
    );
  }
  const llm = new OpenAIChatLLM(config);
  const conversationId = body.conversationId ?? randomUUID();
  const input: ChatTurnInput = {
    jobName: body.jobName,
    materials: body.materials ?? [],
    answer: body.answer,
    answerKey: body.answerKey,
    answerKeys: body.answerKeys,
    finalize: body.finalize,
    messages: body.messages ?? [],
    llm,
    model: config.model,
  };
  llm.resetUsage();

  let result: ChatTurnResult;
  try {
    result = await runTurn(input);
  } catch (error) {
    if (error instanceof GraphGenerationError) {
      const reasonMessages: Record<string, string> = {
        invalid_json: "模型输出格式不正确，已自动重试仍未成功，请重试",
        missing_fields: "生成内容缺少必要章节或字段，已自动重试仍未成功，请重试",
        audit_failed:
          "生成内容未通过真实性校验，已自动重试仍未成功，请重试",
      };
      return Response.json(
        {
          error: "generate_failed",
          reason: error.reason,
          message:
            reasonMessages[error.reason] ?? "生成失败，请检查模型服务后重试",
        },
        { status: 502 },
      );
    }
    throw error;
  }
  db.upsertConversation(conversationId, body.mapId ?? null, result.messages);
  recordUsage(db, {
    userId,
    model: config.model,
    inputTokens: llm.totalUsage.inputTokens,
    outputTokens: llm.totalUsage.outputTokens,
  });

  if (result.action === "ask") {
    return sse(toAskEvent(result));
  }
  return sse(toDoneEvent(result, conversationId));
}
