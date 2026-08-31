import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const MAX_MAPS_PER_USER = 500;
export const MAX_ACCOUNTS_PER_INSTANCE = 100;

export interface MapRecord {
  id: string;
  owner_id?: string;
  job_name: string;
  company: string;
  department: string;
  namespace: string;
  status: string;
  confirmed_at?: string | null;
  deleted_at?: string | null;
  latest_version_date?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VersionRecord {
  id: string;
  map_id: string;
  name: string;
  date: string;
  data: string;
  base_data: string;
  is_current: number;
}

export interface UsageRecord {
  id?: string;
  user_id: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_cny: number;
  created_at?: string;
}

export interface EmbeddingRecord {
  map_id: string;
  version_id: string;
  embedding: string;
  model: string;
  updated_at: string;
}

export interface AccountRecord {
  id: string;
  name: string;
  password_hash: string;
  model_key_enc?: string | null;
  embedding_key_enc?: string | null;
  created_at?: string;
}

export class AppDb {
  constructor(private readonly db: Database.Database) {}

  get rawDatabase(): Database.Database {
    return this.db;
  }

  static open(filePath = path.join(process.cwd(), "data", "job-map.db")) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    return new AppDb(new Database(filePath));
  }

  init(schemaPath = path.join(process.cwd(), "db", "schema.sql")) {
    const schema = fs.readFileSync(schemaPath, "utf-8");
    this.db.exec(schema);
    const columns = this.db.prepare("PRAGMA table_info(maps)").all() as Array<{
      name: string;
    }>;
    if (!columns.some((column) => column.name === "confirmed_at")) {
      this.db.exec("ALTER TABLE maps ADD COLUMN confirmed_at TEXT");
    }
    if (!columns.some((column) => column.name === "deleted_at")) {
      this.db.exec("ALTER TABLE maps ADD COLUMN deleted_at TEXT");
    }
    if (!columns.some((column) => column.name === "owner_id")) {
      this.db.exec("ALTER TABLE maps ADD COLUMN owner_id TEXT DEFAULT ''");
    }
    const sessionColumns = this.db
      .prepare("PRAGMA table_info(sessions)")
      .all() as Array<{ name: string }>;
    if (!sessionColumns.some((column) => column.name === "expires_at")) {
      this.db.exec("ALTER TABLE sessions ADD COLUMN expires_at TEXT");
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_maps_owner ON maps(owner_id)");
    this.db
      .prepare(
        `DELETE FROM sessions
         WHERE expires_at IS NOT NULL AND expires_at <= datetime('now')`,
      )
      .run();
    this.db
      .prepare(
        `UPDATE maps SET confirmed_at = updated_at
         WHERE status = 'confirmed' AND (confirmed_at IS NULL OR confirmed_at = '')`,
      )
      .run();
    this.purgeExpiredDeletedMaps();
  }

  close() {
    this.db.close();
  }

  createMap(input: {
    ownerId?: string;
    jobName: string;
    company?: string;
    department?: string;
    namespace?: string;
  }): MapRecord {
    const id = randomUUID();
    const namespace = input.namespace ?? `map_${id}`;
    this.db
      .prepare(
        `INSERT INTO maps (id, owner_id, job_name, company, department, namespace, status)
         VALUES (?, ?, ?, ?, ?, ?, 'draft')`,
      )
      .run(
        id,
        input.ownerId ?? "",
        input.jobName,
        input.company ?? "",
        input.department ?? "",
        namespace,
      );
    return this.getMap(id)!;
  }

  getMap(id: string, ownerId?: string): MapRecord | null {
    const row = ownerId
      ? this.db
          .prepare("SELECT * FROM maps WHERE id = ? AND owner_id = ?")
          .get(id, ownerId)
      : this.db.prepare("SELECT * FROM maps WHERE id = ?").get(id);
    return (row as MapRecord) ?? null;
  }

  listMaps(ownerId?: string): MapRecord[] {
    const where = ownerId ? " WHERE m.deleted_at IS NULL AND m.owner_id = ?" : " WHERE m.deleted_at IS NULL";
    return this.db
      .prepare(
        `SELECT m.*,
                (SELECT MAX(date) FROM versions v WHERE v.map_id = m.id)
                  AS latest_version_date
         FROM maps m
         ${where}
         ORDER BY COALESCE(
           (SELECT MAX(date) FROM versions v WHERE v.map_id = m.id),
           m.updated_at
         ) DESC${ownerId ? " LIMIT 500" : ""}`,
      )
      .all(ownerId ? [ownerId] : []) as MapRecord[];
  }

  listDeletedMaps(ownerId?: string): MapRecord[] {
    const where = ownerId
      ? " AND owner_id = ?"
      : "";
    return this.db
      .prepare(
        `SELECT * FROM maps
         WHERE deleted_at IS NOT NULL
           AND deleted_at >= datetime('now', '-7 days')${where}
         ORDER BY deleted_at DESC`,
      )
      .all(ownerId ? [ownerId] : []) as MapRecord[];
  }

  softDeleteMap(id: string): boolean {
    const result = this.db
      .prepare(
        `UPDATE maps SET deleted_at = datetime('now')
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .run(id);
    return result.changes > 0;
  }

  restoreMap(id: string): boolean {
    const result = this.db
      .prepare("UPDATE maps SET deleted_at = NULL WHERE id = ?")
      .run(id);
    return result.changes > 0;
  }

  purgeExpiredDeletedMaps() {
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `DELETE FROM versions WHERE map_id IN (
             SELECT id FROM maps
             WHERE deleted_at IS NOT NULL
               AND deleted_at < datetime('now', '-7 days')
           )`,
        )
        .run();
      this.db
        .prepare(
          `DELETE FROM conversations WHERE map_id IN (
             SELECT id FROM maps
             WHERE deleted_at IS NOT NULL
               AND deleted_at < datetime('now', '-7 days')
           )`,
        )
        .run();
      this.db
        .prepare(
          `DELETE FROM job_embeddings WHERE map_id IN (
             SELECT id FROM maps
             WHERE deleted_at IS NOT NULL
               AND deleted_at < datetime('now', '-7 days')
           )`,
        )
        .run();
      this.db
        .prepare(
          `DELETE FROM maps
           WHERE deleted_at IS NOT NULL
             AND deleted_at < datetime('now', '-7 days')`,
        )
        .run();
    });
    tx();
  }

  updateMap(
    id: string,
    fields: Partial<Pick<MapRecord, "job_name" | "company" | "department" | "status">>,
  ) {
    const current = this.getMap(id);
    if (!current) return null;
    const next = { ...current };
    if (fields.job_name !== undefined) next.job_name = fields.job_name;
    if (fields.company !== undefined) next.company = fields.company;
    if (fields.department !== undefined) next.department = fields.department;
    if (fields.status !== undefined) next.status = fields.status;
    if (next.status === "confirmed" && !next.confirmed_at) {
      next.confirmed_at = new Date().toISOString();
    }
    this.db
      .prepare(
        `UPDATE maps SET job_name = ?, company = ?, department = ?, status = ?, confirmed_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.job_name,
        next.company,
        next.department,
        next.status,
        next.confirmed_at ?? null,
        next.updated_at,
        id,
      );
    return this.getMap(id);
  }

  deleteMap(id: string): boolean {
    const tx = this.db.transaction(() => {
      this.db.prepare("DELETE FROM versions WHERE map_id = ?").run(id);
      this.db.prepare("DELETE FROM conversations WHERE map_id = ?").run(id);
      this.db.prepare("DELETE FROM job_embeddings WHERE map_id = ?").run(id);
      const result = this.db.prepare("DELETE FROM maps WHERE id = ?").run(id);
      return result.changes > 0;
    });
    return tx();
  }

  createVersion(input: {
    mapId: string;
    name: string;
    data: unknown;
    baseData: unknown;
    setCurrent?: boolean;
  }): VersionRecord {
    const id = randomUUID();
    const date = new Date().toISOString();
    const isCurrent = input.setCurrent ? 1 : 0;
    this.db
      .prepare(
        `INSERT INTO versions (id, map_id, name, date, data, base_data, is_current)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.mapId,
        input.name,
        date,
        JSON.stringify(input.data),
        JSON.stringify(input.baseData),
        isCurrent,
      );
    if (input.setCurrent) {
      this.setCurrentVersion(input.mapId, id);
    }
    return this.getVersion(id)!;
  }

  listVersions(mapId: string): VersionRecord[] {
    return this.db
      .prepare("SELECT * FROM versions WHERE map_id = ? ORDER BY date DESC")
      .all(mapId) as VersionRecord[];
  }

  getVersion(id: string): VersionRecord | null {
    const row = this.db.prepare("SELECT * FROM versions WHERE id = ?").get(id);
    return (row as VersionRecord) ?? null;
  }

  getCurrentVersion(mapId: string): VersionRecord | null {
    const row = this.db
      .prepare("SELECT * FROM versions WHERE map_id = ? AND is_current = 1 LIMIT 1")
      .get(mapId);
    return (row as VersionRecord) ?? null;
  }

  updateVersionData(versionId: string, data: unknown) {
    this.db
      .prepare("UPDATE versions SET data = ? WHERE id = ?")
      .run(JSON.stringify(data), versionId);
  }

  setCurrentVersion(mapId: string, versionId: string) {
    const tx = this.db.transaction(() => {
      const version = this.getVersion(versionId);
      this.db
        .prepare("UPDATE versions SET is_current = 0 WHERE map_id = ?")
        .run(mapId);
      this.db
        .prepare("UPDATE versions SET is_current = 1 WHERE id = ? AND map_id = ?")
        .run(versionId, mapId);
      if (version) {
        this.db
          .prepare("UPDATE maps SET updated_at = ? WHERE id = ?")
          .run(version.date, mapId);
      }
    });
    tx();
  }

  deleteVersion(versionId: string) {
    this.db.prepare("DELETE FROM versions WHERE id = ?").run(versionId);
  }

  renameVersion(versionId: string, name: string) {
    this.db.prepare("UPDATE versions SET name = ? WHERE id = ?").run(name, versionId);
  }

  upsertConversation(id: string, mapId: string | null, messages: unknown) {
    const existing = this.db
      .prepare("SELECT id FROM conversations WHERE id = ?")
      .get(id);
    if (existing) {
      this.db
        .prepare(
          `UPDATE conversations SET messages = ?, updated_at = datetime('now')
           WHERE id = ?`,
        )
        .run(JSON.stringify(messages), id);
    } else {
      this.db
        .prepare(
          `INSERT INTO conversations (id, map_id, messages) VALUES (?, ?, ?)`,
        )
        .run(id, mapId, JSON.stringify(messages));
    }
  }

  getConversation(id: string): { id: string; map_id: string | null; messages: string } | null {
    const row = this.db
      .prepare("SELECT id, map_id, messages FROM conversations WHERE id = ?")
      .get(id);
    return (row as { id: string; map_id: string | null; messages: string }) ?? null;
  }

  addUsageRecord(record: UsageRecord) {
    this.db
      .prepare(
        `INSERT INTO usage_records (id, user_id, model, input_tokens, output_tokens, cost_cny)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id ?? randomUUID(),
        record.user_id,
        record.model,
        record.input_tokens,
        record.output_tokens,
        record.cost_cny,
      );
  }

  getUsageTotal(userId: string): {
    input_tokens: number;
    output_tokens: number;
    cost_cny: number;
  } {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens,
                COALESCE(SUM(cost_cny), 0) AS cost_cny
         FROM usage_records WHERE user_id = ?`,
      )
      .get(userId) as {
      input_tokens: number;
      output_tokens: number;
      cost_cny: number;
    };
    return row;
  }

  setSetting(key: string, value: string) {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  }

  getSetting(key: string): string | null {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  countMaps(ownerId?: string): number {
    const where = ownerId
      ? " WHERE deleted_at IS NULL AND owner_id = ?"
      : " WHERE deleted_at IS NULL";
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count FROM maps
         ${where}`,
      )
      .get(ownerId ? [ownerId] : []) as { count: number };
    return row.count;
  }

  countAccounts(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS count FROM accounts")
      .get() as { count: number };
    return row.count;
  }

  upsertEmbedding(
    mapId: string,
    versionId: string,
    vector: number[],
    model: string,
  ) {
    this.db
      .prepare(
        `INSERT INTO job_embeddings (map_id, version_id, embedding, model, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(map_id) DO UPDATE SET
           version_id = excluded.version_id,
           embedding = excluded.embedding,
           model = excluded.model,
           updated_at = datetime('now')`,
      )
      .run(mapId, versionId, JSON.stringify(vector), model);
  }

  getEmbedding(mapId: string): EmbeddingRecord | null {
    const row = this.db
      .prepare("SELECT * FROM job_embeddings WHERE map_id = ?")
      .get(mapId);
    return (row as EmbeddingRecord) ?? null;
  }

  listEmbeddings(): EmbeddingRecord[] {
    return this.db.prepare("SELECT * FROM job_embeddings").all() as EmbeddingRecord[];
  }

  deleteEmbedding(mapId: string) {
    this.db.prepare("DELETE FROM job_embeddings WHERE map_id = ?").run(mapId);
  }

  createAccount(input: {
    id?: string;
    name: string;
    passwordHash: string;
  }): AccountRecord {
    const id = input.id ?? randomUUID();
    this.db
      .prepare(
        `INSERT INTO accounts (id, name, password_hash)
         VALUES (?, ?, ?)`,
      )
      .run(id, input.name, input.passwordHash);
    return this.getAccount(id)!;
  }

  getAccountByName(name: string): AccountRecord | null {
    const row = this.db
      .prepare("SELECT * FROM accounts WHERE name = ?")
      .get(name);
    return (row as AccountRecord) ?? null;
  }

  getAccount(id: string): AccountRecord | null {
    const row = this.db.prepare("SELECT * FROM accounts WHERE id = ?").get(id);
    return (row as AccountRecord) ?? null;
  }

  updateAccountKeys(
    id: string,
    keys: { modelKeyEnc?: string; embeddingKeyEnc?: string },
  ) {
    this.db
      .prepare(
        `UPDATE accounts
         SET model_key_enc = COALESCE(?, model_key_enc),
             embedding_key_enc = COALESCE(?, embedding_key_enc)
         WHERE id = ?`,
      )
      .run(keys.modelKeyEnc ?? null, keys.embeddingKeyEnc ?? null, id);
  }

  createSession(accountId: string): { id: string; account_id: string } {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO sessions (id, account_id, expires_at)
         VALUES (?, ?, datetime('now', '+30 days'))`,
      )
      .run(id, accountId);
    return { id, account_id: accountId };
  }

  getAccountBySession(sessionId: string): AccountRecord | null {
    const row = this.db
      .prepare(
        `SELECT a.* FROM sessions s
         JOIN accounts a ON a.id = s.account_id
         WHERE s.id = ?
           AND (s.expires_at IS NULL OR s.expires_at > datetime('now'))`,
      )
      .get(sessionId);
    return (row as AccountRecord) ?? null;
  }

  listChatHistory(
    accountId: string,
    limit = 50,
  ): Array<{ role: "user" | "assistant"; content: string }> {
    return this.db
      .prepare(
        `SELECT role, content FROM chat_history
         WHERE account_id = ?
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(accountId, limit)
      .reverse() as Array<{ role: "user" | "assistant"; content: string }>;
  }

  saveChatHistory(
    accountId: string,
    messages: Array<{ role: "user" | "assistant"; content: string }>,
    limit = 50,
  ) {
    const tx = this.db.transaction(() => {
      this.db
        .prepare("DELETE FROM chat_history WHERE account_id = ?")
        .run(accountId);
      const insert = this.db.prepare(
        `INSERT INTO chat_history (account_id, role, content)
         VALUES (?, ?, ?)`,
      );
      for (const message of messages.slice(-limit)) {
        insert.run(accountId, message.role, message.content);
      }
    });
    tx();
  }

  deleteSession(sessionId: string) {
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
  }
}

let dbSingleton: AppDb | null = null;

export function getDb(): AppDb {
  if (!dbSingleton) {
    dbSingleton = AppDb.open();
    dbSingleton.init();
  }
  return dbSingleton;
}
