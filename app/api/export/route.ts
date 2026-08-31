import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentGraph, getCurrentSnapshot } from "@/lib/graph-repo";
import {
  applySnapshotToGraph,
  buildHtmlExport,
  buildJsonExport,
  graphToMarkdown,
} from "@/lib/exporter";
import type { EditableSnapshot } from "@/lib/editor";
import { requireAccount } from "@/lib/auth";

function download(
  content: string,
  filename: string,
  type: string,
  mode: "attachment" | "inline" = "attachment",
) {
  const disposition =
    mode === "inline" ? "inline" : `attachment`;
  return new Response(content, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(req.url);
  const mapId = searchParams.get("mapId") ?? "";
  const format = searchParams.get("format") ?? "md";
  const inline = searchParams.get("inline") === "1";
  return handleExport(mapId, format, inline, auth.account.id);
}

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as { mapId?: string; format?: string };
  return handleExport(body.mapId ?? "", body.format ?? "md", false, auth.account.id);
}

function handleExport(
  mapId: string,
  format: string,
  inline = false,
  ownerId = "",
) {
  const db = getDb();
  const map = db.getMap(mapId, ownerId);
  if (!map) return Response.json({ error: "not found" }, { status: 404 });
  const graph = getCurrentGraph(db, mapId);
  if (!graph) return Response.json({ error: "no graph" }, { status: 400 });
  const snapshot = getCurrentSnapshot(db, mapId);

  if (format === "html") {
    return download(
      buildHtmlExport(map, graph, snapshot),
      `岗位图谱-${map.job_name}.html`,
      "text/html;charset=utf-8",
      inline ? "inline" : "attachment",
    );
  }
  if (format === "json") {
    return download(
      buildJsonExport(graph, snapshot ?? undefined),
      `岗位图谱-${map.job_name}.json`,
      "application/json;charset=utf-8",
    );
  }
  const effectiveGraph = snapshot
    ? applySnapshotToGraph(graph, snapshot as EditableSnapshot)
    : graph;
  return download(
    graphToMarkdown(effectiveGraph),
    `岗位图谱-${map.job_name}.md`,
    "text/markdown;charset=utf-8",
  );
}
