import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentGraph } from "@/lib/graph-repo";
import { getModelConfig, OpenAIChatLLM } from "@/lib/llm";
import { buildRefreshS5Messages } from "@/lib/prompts";
import { recordUsage } from "@/lib/usage";
import { applySnapshotToGraph } from "@/lib/exporter";
import { normalizeGraphConsistency } from "@/lib/graph-content";
import type { EditableSnapshot } from "@/lib/editor";
import { requireAccount } from "@/lib/auth";

function parseS5Data(content: string): Record<string, unknown> | null {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as {
      s5?: { data?: Record<string, unknown> };
      data?: Record<string, unknown>;
    };
    const data = parsed.s5?.data ?? parsed.data;
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

function setSnapshotEntryText(
  entry: unknown,
  text: string,
): unknown {
  if (typeof entry === "string") return text;
  return { ...(entry as object), html: text, text };
}

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    mapId?: string;
    snapshot?: Record<string, unknown>;
  };
  const mapId = body.mapId ?? "";
  if (!mapId) {
    return Response.json({ error: "mapId is required" }, { status: 400 });
  }

  const db = getDb();
  if (!db.getMap(mapId, auth.account.id)) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  const graph = getCurrentGraph(db, mapId);
  if (!graph) {
    return Response.json({ error: "no graph" }, { status: 400 });
  }
  const snapshot =
    (body.snapshot as EditableSnapshot | undefined) ?? undefined;
  const effective = snapshot
    ? normalizeGraphConsistency(
        applySnapshotToGraph(graph, snapshot),
      )
    : graph;
  const config = getModelConfig(db, auth.account.id);
  if (!config.apiKey) {
    return Response.json(
      { error: "请先在设置页配置模型 Key" },
      { status: 400 },
    );
  }
  const llm = new OpenAIChatLLM(config);
  llm.resetUsage();

  try {
    const content = await llm.streamText({
      model: config.model,
      messages: buildRefreshS5Messages(effective),
    });
    const generated = parseS5Data(content);
    recordUsage(db, {
      userId: auth.account.id,
      model: config.model,
      inputTokens: llm.totalUsage.inputTokens,
      outputTokens: llm.totalUsage.outputTokens,
    });

    const nextSnapshot: Record<string, unknown> = snapshot
      ? { ...snapshot }
      : {};
    if (generated) {
      const labels = ["信息来源", "更新建议", "免责声明"];
      for (const [label, value] of Object.entries(generated)) {
        if (typeof value !== "string") continue;
        const matchedKey = Object.keys(nextSnapshot).find((key) => {
          const entry = nextSnapshot[key];
          if (typeof entry !== "object" || entry === null) return false;
          const meta = entry as { section?: string; key?: string; label?: string; userEdited?: boolean };
          if (meta.userEdited) return false;
          return (
            meta.section === "s5" &&
            labels.includes(meta.label ?? "") &&
            (meta.label === label || meta.key === label)
          );
        });
        if (matchedKey) {
          nextSnapshot[matchedKey] = setSnapshotEntryText(
            nextSnapshot[matchedKey],
            value,
          );
        }
      }
    }
    return Response.json({ snapshot: nextSnapshot, refreshed: true });
  } catch {
    return Response.json({
      snapshot: snapshot ?? {},
      refreshed: false,
    });
  }
}
