import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { safeSettings, updateModelSettings } from "@/lib/settings";
import { requireAccount } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  return Response.json({ settings: safeSettings(getDb(), auth.account.id) });
}

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    model?: string;
    baseURL?: string;
    apiKey?: string;
    embeddingApiKey?: string;
  };
  const db = getDb();
  updateModelSettings(db, auth.account.id, body);
  return Response.json({
    settings: safeSettings(db, auth.account.id),
  });
}
