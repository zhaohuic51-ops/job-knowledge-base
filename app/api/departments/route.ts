import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { addDepartment, getDepartments } from "@/lib/departments";
import { requireAccount } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  return Response.json({
    departments: getDepartments(getDb(), auth.account.id),
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as { name?: string };
  if (!body.name?.trim()) {
    return Response.json({ error: "name is required" }, { status: 400 });
  }
  return Response.json({
    departments: addDepartment(getDb(), body.name, auth.account.id),
  });
}
