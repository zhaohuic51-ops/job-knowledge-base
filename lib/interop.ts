export interface EditableEntry {
  html: string;
  text: string;
}

export type EditableData = Record<string, EditableEntry | string>;

export interface VersionInput {
  id: string;
  name: string;
  date: string;
  data: EditableData;
  baseData?: EditableData;
}

export interface NormalizedVersion {
  id: string;
  name: string;
  date: string;
  data: Record<string, EditableEntry>;
  baseData: Record<string, EditableEntry>;
}

export function toEditableEntry(value: EditableEntry | string): EditableEntry {
  if (typeof value === "string") {
    return { html: value, text: value.replace(/<[^>]*>/g, "").trim() };
  }
  return { html: value.html ?? "", text: value.text ?? "" };
}

export function normalizeEditableData(data: EditableData | undefined): Record<string, EditableEntry> {
  if (!data) return {};
  const result: Record<string, EditableEntry> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "__meta") continue;
    result[key] = toEditableEntry(value);
  }
  return result;
}

export function remapLegacyData(
  data: EditableData,
  eidOrder: string[],
): Record<string, EditableEntry> {
  const result = normalizeEditableData(data);
  const hasEid = Object.keys(result).some((key) => /^e\d+$/.test(key));
  if (hasEid || eidOrder.length === 0) return result;

  const remapped: Record<string, EditableEntry> = {};
  for (let i = 0; i < eidOrder.length; i += 1) {
    const legacyKey = `edit_${i}`;
    if (data[legacyKey] !== undefined) {
      remapped[eidOrder[i]] = toEditableEntry(data[legacyKey]);
    }
  }
  return Object.keys(remapped).length > 0 ? remapped : result;
}

export function normalizeVersion(version: VersionInput): NormalizedVersion {
  const data = normalizeEditableData(version.data);
  const baseData = normalizeEditableData(version.baseData ?? version.data);
  return {
    id: version.id,
    name: version.name,
    date: version.date || new Date().toISOString(),
    data,
    baseData,
  };
}

export function stripDeleteButtons(html: string): string {
  return html.replace(
    /<\s*button[^>]*class=["'][^"']*\bdel-btn\b[^"']*["'][^>]*>[\s\S]*?<\s*\/\s*button\s*>/gi,
    "",
  );
}

export function sanitizeEditableHtml(html: string): string {
  return html
    .replace(/<span[^>]*>\s*<\/span>/gi, "")
    .replace(/<div[^>]*>\s*<\/div>/gi, "")
    .replace(/^(<br\s*\/?>\s*)+/, "")
    .replace(/<br\s*\/?>\s*$/, "")
    .replace(/(<br\s*\/?>\s*){2,}/gi, "<br>")
    .trim();
}
