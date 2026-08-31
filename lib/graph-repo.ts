import type { AppDb } from "@/lib/db";
import type { JobGraph } from "@/lib/schema";
import { graphFromVersionData } from "@/lib/editor";

export function saveGraphAsVersion(
  db: AppDb,
  mapId: string,
  graph: JobGraph,
  name?: string,
) {
  const data = { __graph: graph };
  return db.createVersion({
    mapId,
    name: name ?? graph.meta.jobName,
    data,
    baseData: JSON.parse(JSON.stringify(data)),
    setCurrent: true,
  });
}

export function getCurrentGraph(db: AppDb, mapId: string): JobGraph | null {
  const version = db.getCurrentVersion(mapId);
  if (!version) return null;
  return graphFromVersionData(JSON.parse(version.data));
}

export function saveEditableSnapshot(
  db: AppDb,
  mapId: string,
  snapshot: Record<string, unknown>,
) {
  const version = db.getCurrentVersion(mapId);
  if (!version) return;
  const data = JSON.parse(version.data) as Record<string, unknown>;
  data.__snapshot = snapshot;
  db.updateVersionData(version.id, data);
}

export function getCurrentSnapshot(
  db: AppDb,
  mapId: string,
): Record<string, unknown> | null {
  const version = db.getCurrentVersion(mapId);
  if (!version) return null;
  const data = JSON.parse(version.data) as Record<string, unknown>;
  return (data.__snapshot as Record<string, unknown>) ?? null;
}
