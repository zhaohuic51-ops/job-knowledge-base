import { NextRequest } from "next/server";
import { getDb, MAX_ACCOUNTS_PER_INSTANCE } from "@/lib/db";
import {
  hashPassword,
  SESSION_COOKIE,
} from "@/lib/auth";
import { EXAMPLE_JOB_NAME, loadExampleGraph } from "@/lib/example";
import { saveGraphAsVersion } from "@/lib/graph-repo";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    name?: string;
    password?: string;
  };
  const name = body.name?.trim() ?? "";
  const password = body.password ?? "";
  if (!name || name.length > 30) {
    return Response.json({ error: "账号名称不能为空且不超过30字" }, { status: 400 });
  }
  if (password.length < 6) {
    return Response.json({ error: "密码至少6位" }, { status: 400 });
  }
  const db = getDb();
  if (db.countAccounts() >= MAX_ACCOUNTS_PER_INSTANCE) {
    return Response.json(
      { error: "账号数量已达上限（100）" },
      { status: 429 },
    );
  }
  if (db.getAccountByName(name)) {
    return Response.json({ error: "该账号已存在" }, { status: 409 });
  }
  const account = db.createAccount({
    name,
    passwordHash: hashPassword(password),
  });
  const map = db.createMap({
    ownerId: account.id,
    jobName: EXAMPLE_JOB_NAME,
    company: "666",
    department: "代肝部",
  });
  db.updateMap(map.id, {
    company: "666",
    department: "代肝部",
    status: "confirmed",
  });
  saveGraphAsVersion(db, map.id, loadExampleGraph(), "示例版本");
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
