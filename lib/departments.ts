import type { AppDb } from "@/lib/db";

const DEPARTMENTS_KEY = "departments";

function keyFor(ownerId: string): string {
  return ownerId ? `${DEPARTMENTS_KEY}:${ownerId}` : DEPARTMENTS_KEY;
}

function normalize(list: string[]): string[] {
  return [...new Set(list.map((item) => item.trim()).filter(Boolean))];
}

export function getDepartments(db: AppDb, ownerId = "default"): string[] {
  const raw = db.getSetting(keyFor(ownerId));
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return normalize(parsed.filter((item) => typeof item === "string"));
      }
    } catch {
      // fall through to seed from existing maps
    }
  }
  const fromMaps = normalize(
    db
      .listMaps(ownerId)
      .map((map) => map.department)
      .filter((department) => department && department !== "待确认"),
  );
  if (fromMaps.length) {
    setDepartments(db, fromMaps, ownerId);
  }
  return fromMaps;
}

export function setDepartments(
  db: AppDb,
  list: string[],
  ownerId = "default",
) {
  db.setSetting(keyFor(ownerId), JSON.stringify(normalize(list)));
}

export function addDepartment(
  db: AppDb,
  name: string,
  ownerId = "default",
): string[] {
  const cleaned = name.trim();
  if (!cleaned) return getDepartments(db, ownerId);
  const list = getDepartments(db, ownerId);
  if (!list.includes(cleaned)) {
    list.push(cleaned);
    setDepartments(db, list, ownerId);
  }
  return getDepartments(db, ownerId);
}
