import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { AppDb } from "@/lib/db";

function makeDb() {
  const db = new AppDb(new Database(":memory:"));
  db.init();
  return db;
}

describe("AppDb", () => {
  it("creates and reads a map", () => {
    const db = makeDb();
    const map = db.createMap({
      jobName: "产品运营",
      company: "示例公司",
      department: "增长运营部门",
    });
    expect(map.job_name).toBe("产品运营");
    expect(db.getMap(map.id)?.company).toBe("示例公司");
    expect(db.listMaps()).toHaveLength(1);
    db.close();
  });

  it("manages versions and current version", () => {
    const db = makeDb();
    const map = db.createMap({ jobName: "数据分析师" });
    const v1 = db.createVersion({
      mapId: map.id,
      name: "v1",
      data: { e0: { html: "a", text: "a" } },
      baseData: { e0: { html: "a", text: "a" } },
      setCurrent: true,
    });
    const v2 = db.createVersion({
      mapId: map.id,
      name: "v2",
      data: { e0: { html: "b", text: "b" } },
      baseData: { e0: { html: "b", text: "b" } },
      setCurrent: true,
    });
    const versions = db.listVersions(map.id);
    expect(versions).toHaveLength(2);
    expect(versions.find((v) => v.id === v2.id)?.is_current).toBe(1);
    expect(versions.find((v) => v.id === v1.id)?.is_current).toBe(0);
    db.setCurrentVersion(map.id, v1.id);
    expect(db.getVersion(v1.id)?.is_current).toBe(1);
    db.deleteVersion(v2.id);
    expect(db.listVersions(map.id)).toHaveLength(1);
    db.close();
  });

  it("persists conversations and usage", () => {
    const db = makeDb();
    db.upsertConversation("conv-1", null, [{ role: "user", content: "hi" }]);
    expect(JSON.parse(db.getConversation("conv-1")!.messages)).toHaveLength(1);
    db.addUsageRecord({
      user_id: "default",
      model: "deepseek-chat",
      input_tokens: 100,
      output_tokens: 50,
      cost_cny: 0.1,
    });
    expect(db.getUsageTotal("default").cost_cny).toBeCloseTo(0.1);
    expect(db.getUsageTotal("default").input_tokens).toBe(100);
    db.close();
  });

  it("stores encrypted settings values", () => {
    const db = makeDb();
    db.setSetting("model_key_enc", "encrypted-value");
    expect(db.getSetting("model_key_enc")).toBe("encrypted-value");
    db.close();
  });

  it("stores and updates job embeddings per map", () => {
    const db = makeDb();
    const map = db.createMap({ jobName: "产品运营" });
    db.upsertEmbedding(map.id, "version-1", [0.1, 0.2, 0.3], "doubao-embedding");
    const row = db.getEmbedding(map.id)!;
    expect(row.version_id).toBe("version-1");
    expect(JSON.parse(row.embedding)).toEqual([0.1, 0.2, 0.3]);
    expect(db.listEmbeddings()).toHaveLength(1);

    db.upsertEmbedding(map.id, "version-2", [0.4, 0.5], "doubao-embedding");
    expect(JSON.parse(db.getEmbedding(map.id)!.embedding)).toEqual([0.4, 0.5]);
    expect(db.listEmbeddings()).toHaveLength(1);

    db.deleteEmbedding(map.id);
    expect(db.getEmbedding(map.id)).toBeNull();
    db.close();
  });

  it("counts all active maps for the limit check", () => {
    const db = makeDb();
    db.createMap({ jobName: "A" });
    db.createMap({ jobName: "B" });
    expect(db.countMaps()).toBe(2);
    db.close();
  });

  it("expires sessions after their expiry time", () => {
    const db = makeDb();
    const account = db.createAccount({
      name: "ccc",
      passwordHash: "hash",
    });
    const session = db.createSession(account.id);
    expect(db.getAccountBySession(session.id)?.id).toBe(account.id);
    db.rawDatabase.prepare(
      "UPDATE sessions SET expires_at = datetime('now', '-1 minute') WHERE id = ?",
    ).run(session.id);
    expect(db.getAccountBySession(session.id)).toBeNull();
    db.close();
  });

  it("saves per-account chat history capped at 50", () => {
    const db = makeDb();
    const a = db.createAccount({ name: "a", passwordHash: "hash" });
    const b = db.createAccount({ name: "b", passwordHash: "hash" });
    const messages = Array.from({ length: 60 }, (_, index) => ({
      role: "user" as const,
      content: `消息 ${index}`,
    }));
    db.saveChatHistory(a.id, messages);
    db.saveChatHistory(b.id, [
      { role: "user", content: "B 的第一条" },
      { role: "assistant", content: "B 的回答" },
    ]);
    const aHistory = db.listChatHistory(a.id);
    expect(aHistory).toHaveLength(50);
    expect(aHistory[0].content).toBe("消息 10");
    expect(aHistory[49].content).toBe("消息 59");
    expect(db.listChatHistory(b.id)).toHaveLength(2);
    expect(db.listChatHistory(b.id)[1].content).toBe("B 的回答");
    db.close();
  });
});
