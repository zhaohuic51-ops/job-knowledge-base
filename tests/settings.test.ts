import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { AppDb } from "@/lib/db";
import {
  classifyConnectionError,
  getStoredApiKey,
  getStoredEmbeddingKey,
  safeSettings,
  updateModelSettings,
} from "@/lib/settings";

function makeDb() {
  const db = new AppDb(new Database(":memory:"));
  db.init();
  return db;
}

describe("settings", () => {
  it("stores keys encrypted and never returns plaintext in safe settings", () => {
    const db = makeDb();
    const account = db.createAccount({
      name: "test",
      passwordHash: "hash",
    });
    updateModelSettings(db, account.id, {
      model: "gpt-4o",
      baseURL: "https://example.com/v1",
      apiKey: "sk-secret",
    });
    expect(db.getAccount(account.id)?.model_key_enc).not.toContain("sk-secret");
    expect(getStoredApiKey(db, account.id)).toBe("sk-secret");
    expect(safeSettings(db, account.id).hasKey).toBe(true);
    expect(safeSettings(db, account.id).model).toBe("deepseek-chat");
    expect(safeSettings(db, account.id).baseURL).toBe("https://api.deepseek.com");
    expect(JSON.stringify(safeSettings(db, account.id))).not.toContain("sk-secret");
    db.close();
  });

  it("classifies connection errors", () => {
    expect(classifyConnectionError({ status: 401 })).toBe("invalid_key");
    expect(classifyConnectionError({ status: 429, message: "insufficient_quota" })).toBe("quota");
    expect(classifyConnectionError(new Error("ECONNREFUSED"))).toBe("network");
  });

  it("stores separate chat and embedding keys", () => {
    const db = makeDb();
    const account = db.createAccount({
      name: "test2",
      passwordHash: "hash",
    });
    updateModelSettings(db, account.id, {
      apiKey: "sk-deepseek",
      embeddingApiKey: "sk-volcengine",
    });
    expect(getStoredApiKey(db, account.id)).toBe("sk-deepseek");
    expect(getStoredEmbeddingKey(db, account.id)).toBe("sk-volcengine");
    expect(safeSettings(db, account.id).hasEmbeddingKey).toBe(true);
    db.close();
  });
});
