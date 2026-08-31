import { getDb } from "@/lib/db";
import { FIXED_MODEL } from "@/lib/settings";
import { requireAccount } from "@/lib/auth";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const db = getDb();
  const used = db.getUsageTotal(auth.account.id).cost_cny;
  return Response.json({
    usage: {
      used,
      model: FIXED_MODEL,
    },
  });
}
