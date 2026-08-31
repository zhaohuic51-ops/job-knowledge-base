import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getAccountFromSession, SESSION_COOKIE } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const account = getAccountFromSession(
    getDb(),
    req.cookies.get(SESSION_COOKIE)?.value,
  );
  if (!account) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({
    account: { id: account.id, name: account.name },
  });
}
