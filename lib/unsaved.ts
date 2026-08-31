const STORAGE_KEY = "job_kb_unsaved_snapshots";

export function getUnsavedSnapshots(): Record<
  string,
  Record<string, unknown>
> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function setUnsavedSnapshot(
  mapId: string,
  snapshot: Record<string, unknown>,
) {
  if (typeof window === "undefined") return;
  const all = getUnsavedSnapshots();
  all[mapId] = snapshot;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function clearUnsavedSnapshot(mapId: string) {
  if (typeof window === "undefined") return;
  const all = getUnsavedSnapshots();
  delete all[mapId];
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
