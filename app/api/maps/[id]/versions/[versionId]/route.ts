import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { requireAccount } from "@/lib/auth";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id, versionId } = await params;
  const db = getDb();
  if (!db.getMap(id, auth.account.id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  const remaining = db.listVersions(id);
  if (remaining.length <= 1) {
    return Response.json({ error: "at least one version required" }, { status: 400 });
  }
  db.deleteVersion(versionId);
  const versions = db.listVersions(id);
  if (!versions.some((v) => v.is_current === 1) && versions[0]) {
    db.setCurrentVersion(id, versions[0].id);
  }
  return Response.json({ versions: db.listVersions(id) });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id, versionId } = await params;
  const body = (await req.json()) as {
    setCurrent?: boolean;
    restoreBase?: boolean;
    name?: string;
  };
  const db = getDb();
  if (!db.getMap(id, auth.account.id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  if (body.name?.trim()) {
    db.renameVersion(versionId, body.name.trim());
  }
  if (body.setCurrent) {
    db.setCurrentVersion(id, versionId);
  }
  if (body.restoreBase) {
    const version = db.getVersion(versionId);
    if (version) {
      db.updateVersionData(versionId, JSON.parse(version.base_data));
    }
  }
  return Response.json({ versions: db.listVersions(id) });
}
