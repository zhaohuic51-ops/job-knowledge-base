import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { requireAccount } from "@/lib/auth";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const db = getDb();
  if (!db.getMap(id, auth.account.id) || !db.restoreMap(id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
