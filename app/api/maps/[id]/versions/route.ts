import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import {
  clearEmbeddingUnavailable,
  getEmbeddingConfig,
  isEmbeddingConfigured,
  markEmbeddingUnavailable,
  rebuildMapEmbedding,
} from "@/lib/embeddings";
import { requireAccount } from "@/lib/auth";

export async function GET(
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
  return Response.json({ versions: db.listVersions(id) });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const body = (await req.json()) as {
    name?: string;
    data?: unknown;
    baseData?: unknown;
    setCurrent?: boolean;
  };
  const db = getDb();
  if (!db.getMap(id, auth.account.id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  const version = db.createVersion({
    mapId: id,
    name: body.name ?? "新版本",
    data: body.data ?? {},
    baseData: body.baseData ?? body.data ?? {},
    setCurrent: body.setCurrent ?? true,
  });
  const config = getEmbeddingConfig(db, auth.account.id);
  if (isEmbeddingConfigured(config) && body.setCurrent !== false) {
    void rebuildMapEmbedding({
      db,
      mapId: id,
      config,
    })
      .then((ok) => {
        if (ok) clearEmbeddingUnavailable(db);
      })
      .catch(() => {
        markEmbeddingUnavailable(db, 10);
      });
  }
  return Response.json({ version }, { status: 201 });
}
