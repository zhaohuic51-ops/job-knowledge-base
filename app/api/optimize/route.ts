import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getModelConfig, OpenAIChatLLM } from "@/lib/llm";
import { buildEditorOptimizeMessages } from "@/lib/prompts";
import { recordUsage } from "@/lib/usage";
import { requireAccount } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    jobName?: string;
    fields?: Array<{ eid: string; label: string; text: string }>;
  };
  if (!body.fields?.length) {
    return Response.json({ error: "fields is required" }, { status: 400 });
  }
  const db = getDb();
  const config = getModelConfig(db, auth.account.id);
  if (!config.apiKey) {
    return Response.json(
      { error: "请先在设置页配置模型 Key" },
      { status: 400 },
    );
  }
  const llm = new OpenAIChatLLM(config);
  llm.resetUsage();
  let content: string;
  try {
    content = await llm.streamText({
      messages: buildEditorOptimizeMessages({
        jobName: body.jobName ?? "",
        fields: body.fields,
      }),
      model: config.model,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/402|insufficient balance/i.test(message)) {
      return Response.json(
        { error: "模型余额不足，请检查 Key 或联系管理员" },
        { status: 402 },
      );
    }
    return Response.json({ error: "AI 请求失败，请稍后重试" }, { status: 502 });
  }
  recordUsage(db, {
    userId: auth.account.id,
    model: config.model,
    inputTokens: llm.totalUsage.inputTokens,
    outputTokens: llm.totalUsage.outputTokens,
  });
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as {
      fields?: Array<{ eid?: string; text?: string }>;
    };
    const inputEids = body.fields.map((field) => field.eid);
    const fields = (parsed.fields ?? [])
      .map((field, index) => ({
        eid:
          field.eid && inputEids.includes(field.eid)
            ? field.eid
            : inputEids[index] ?? "",
        text: typeof field.text === "string" ? field.text : "",
      }))
      .filter((field) => field.eid && field.text);
    return Response.json({ fields });
  } catch {
    return Response.json({ error: "invalid optimize result" }, { status: 502 });
  }
}
