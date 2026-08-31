import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import {
  SESSION_COOKIE,
  verifyPassword,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    name?: string;
    password?: string;
  };
  const db = getDb();
  const account = db.getAccountByName(body.name?.trim() ?? "");
  if (!account || !verifyPassword(body.password ?? "", account.password_hash)) {
    return Response.json({ error: "账号或密码不正确" }, { status: 401 });
  }
  const session = db.createSession(account.id);
  return Response.json(
    {
      account: { id: account.id, name: account.name },
    },
    {
      headers: {
        "Set-Cookie": `${SESSION_COOKIE}=${session.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
      },
    },
  );
}
