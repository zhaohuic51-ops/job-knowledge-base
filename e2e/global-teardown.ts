import Database from "better-sqlite3";
import path from "node:path";

export default async function globalTeardown() {
  const dbPath = path.join(process.cwd(), "data", "job-map.db");
  const db = new Database(dbPath);
  db.pragma("busy_timeout = 5000");
  const accounts = db
    .prepare("SELECT id FROM accounts WHERE name LIKE 'e2e%'")
    .all() as Array<{ id: string }>;
  for (const account of accounts) {
    db.prepare("DELETE FROM sessions WHERE account_id = ?").run(account.id);
    db.prepare("DELETE FROM chat_history WHERE account_id = ?").run(account.id);
    const maps = db
      .prepare("SELECT id FROM maps WHERE owner_id = ?")
      .all(account.id) as Array<{ id: string }>;
    for (const map of maps) {
      db.prepare("DELETE FROM versions WHERE map_id = ?").run(map.id);
      db.prepare("DELETE FROM job_embeddings WHERE map_id = ?").run(map.id);
    }
    db.prepare("DELETE FROM maps WHERE owner_id = ?").run(account.id);
    db.prepare("DELETE FROM usage_records WHERE user_id = ?").run(account.id);
    db.prepare("DELETE FROM accounts WHERE id = ?").run(account.id);
  }
  db.prepare(
    "DELETE FROM chat_history WHERE account_id NOT IN (SELECT id FROM accounts)",
  ).run();
  db.close();
}
