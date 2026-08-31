import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { requireAccount } from "@/lib/auth";

const MAX_MESSAGES = 50;

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const db = getDb();
  return Response.json({
    messages: db.listChatHistory(auth.account.id, MAX_MESSAGES),
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    messages?: Array<{ role?: string; content?: string }>;
  };
  const messages = (body.messages ?? [])
    .filter(
      (message) =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string",
    )
    .map((message) => ({
      role: message.role as "user" | "assistant",
      content: (message.content as string).slice(0, 20_000),
    }))
    .slice(-MAX_MESSAGES);
  if (!messages.length) {
    return Response.json({ error: "messages is required" }, { status: 400 });
  }
  const db = getDb();
  db.saveChatHistory(auth.account.id, messages, MAX_MESSAGES);
  return Response.json({
    messages: db.listChatHistory(auth.account.id, MAX_MESSAGES),
  });
}
