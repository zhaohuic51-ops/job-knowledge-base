import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { saveEditableSnapshot } from "@/lib/graph-repo";
import { requireAccount } from "@/lib/auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const db = getDb();
  const map = db.getMap(id, auth.account.id);
  if (!map) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ map });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const body = (await req.json()) as {
    job_name?: string;
    company?: string;
    department?: string;
    status?: string;
    snapshot?: Record<string, unknown>;
  };
  const db = getDb();
  if (!db.getMap(id, auth.account.id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  if (body.snapshot) {
    saveEditableSnapshot(db, id, body.snapshot);
  }
  const map = db.updateMap(id, {
    job_name: body.job_name,
    company: body.company,
    department: body.department,
    status: body.status,
  });
  if (!map) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ map });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const db = getDb();
  if (!db.getMap(id, auth.account.id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  const permanent = new URL(req.url).searchParams.get("permanent") === "1";
  if (permanent) {
    db.deleteMap(id);
  } else {
    db.softDeleteMap(id);
  }
  return Response.json({ ok: true });
}
