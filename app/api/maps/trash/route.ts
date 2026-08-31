import { getDb } from "@/lib/db";
import { requireAccount } from "@/lib/auth";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  return Response.json({ maps: getDb().listDeletedMaps(auth.account.id) });
}
