import bcrypt from "bcryptjs";
import type { NextRequest } from "next/server";
import { getDb, type AccountRecord, type AppDb } from "@/lib/db";

export const SESSION_COOKIE = "job_kb_session";

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(
  password: string,
  hash: string,
): boolean {
  return bcrypt.compareSync(password, hash);
}

export function getAccountFromSession(
  db: AppDb,
  sessionId: string | undefined,
): AccountRecord | null {
  if (!sessionId) return null;
  return db.getAccountBySession(sessionId);
}

export function getAccountFromRequest(
  db: AppDb,
  req: NextRequest,
): AccountRecord | null {
  return getAccountFromSession(
    db,
    req.cookies.get(SESSION_COOKIE)?.value,
  );
}

export function unauthorizedResponse() {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

export function requireAccount(req: NextRequest) {
  const account = getAccountFromRequest(getDb(), req);
  if (!account) {
    return { response: unauthorizedResponse() };
  }
  return { account };
}
