import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { MAX_MAPS_PER_USER } from "@/lib/db";
import { jsonToGraph } from "@/lib/exporter";
import { saveGraphAsVersion } from "@/lib/graph-repo";
import {
  clearEmbeddingUnavailable,
  getEmbeddingConfig,
  isEmbeddingConfigured,
  markEmbeddingUnavailable,
  rebuildMapEmbedding,
} from "@/lib/embeddings";
import { requireAccount } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as { json?: string };
  if (!body.json) return Response.json({ error: "json is required" }, { status: 400 });
  try {
    const graph = jsonToGraph(body.json);
    const db = getDb();
    if (db.countMaps(auth.account.id) >= MAX_MAPS_PER_USER) {
      return Response.json(
        { error: "map_limit_reached", message: "岗位数量已达上限（500）" },
        { status: 429 },
      );
    }
    const map = db.createMap({
      ownerId: auth.account.id,
      jobName: graph.meta.jobName,
      company: graph.meta.company,
      department: graph.meta.department,
    });
    saveGraphAsVersion(db, map.id, graph);
    const config = getEmbeddingConfig(db, auth.account.id);
    if (isEmbeddingConfigured(config)) {
      void rebuildMapEmbedding({
        db,
        mapId: map.id,
        config,
      })
        .then((ok) => {
          if (ok) clearEmbeddingUnavailable(db);
        })
        .catch(() => {
          markEmbeddingUnavailable(db, 10);
        });
    }
    return Response.json({ map }, { status: 201 });
  } catch {
    return Response.json({ error: "invalid graph json" }, { status: 400 });
  }
}
