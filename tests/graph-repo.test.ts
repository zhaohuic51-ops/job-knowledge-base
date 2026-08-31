import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { AppDb } from "@/lib/db";
import {
  getCurrentGraph,
  getCurrentSnapshot,
  saveEditableSnapshot,
  saveGraphAsVersion,
} from "@/lib/graph-repo";
import type { JobGraph } from "@/lib/schema";

function graph(): JobGraph {
  return {
    meta: { jobName: "产品运营", company: "示例公司" },
    sections: {
      s1: { role: "industry", source: "template", data: { positioning: { text: "推动增长", source: "material" } } },
      s2: { role: "company", source: "interview", data: {} },
      s3: { role: "chain", source: "ai_inferred", data: {} },
      s4: { role: "screening", source: "mixed", data: {} },
      s5: { role: "source_info", source: "user_input", data: {} },
      s6: { role: "ai_context", source: "generated", data: {} },
    },
  };
}

describe("graph-repo", () => {
  it("saves and restores graph as current version", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    saveGraphAsVersion(db, map.id, graph());
    expect(getCurrentGraph(db, map.id)?.meta.jobName).toBe("产品运营");
    db.close();
  });

  it("stores editable snapshots on current version", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    saveGraphAsVersion(db, map.id, graph());
    saveEditableSnapshot(db, map.id, { e0: { html: "新内容", text: "新内容" } });
    const snapshot = getCurrentSnapshot(db, map.id);
    expect(snapshot?.e0).toEqual({ html: "新内容", text: "新内容" });
    db.close();
  });

  it("reads the latest current version content", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    const version1 = saveGraphAsVersion(db, map.id, {
      ...graph(),
      meta: { jobName: "产品运营v1", company: "示例公司" },
    });
    db.createVersion({
      mapId: map.id,
      name: "版本 2",
      data: {
        __graph: {
          ...graph(),
          meta: { jobName: "产品运营v2", company: "示例公司" },
        },
      },
      baseData: {
        __graph: {
          ...graph(),
          meta: { jobName: "产品运营v2", company: "示例公司" },
        },
      },
      setCurrent: true,
    });
    expect(getCurrentGraph(db, map.id)?.meta.jobName).toBe("产品运营v2");
    db.setCurrentVersion(map.id, version1.id);
    expect(getCurrentGraph(db, map.id)?.meta.jobName).toBe("产品运营v1");
    db.close();
  });

  it("deletes a map together with its versions", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    saveGraphAsVersion(db, map.id, graph());
    expect(db.deleteMap(map.id)).toBe(true);
    expect(db.getMap(map.id)).toBeNull();
    expect(db.listVersions(map.id)).toHaveLength(0);
    db.close();
  });

  it("records the confirmation time when a map is confirmed", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    const updated = db.updateMap(map.id, { status: "confirmed" });
    expect(updated?.status).toBe("confirmed");
    expect(updated?.confirmed_at).toBeTruthy();
    db.close();
  });

  it("soft deletes and restores a map within the recycle window", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    saveGraphAsVersion(db, map.id, graph());
    expect(db.softDeleteMap(map.id)).toBe(true);
    expect(db.listMaps()).toHaveLength(0);
    expect(db.listDeletedMaps()).toHaveLength(1);
    expect(db.getMap(map.id)).not.toBeNull();
    expect(db.restoreMap(map.id)).toBe(true);
    expect(db.listMaps()).toHaveLength(1);
    expect(db.listDeletedMaps()).toHaveLength(0);
    db.close();
  });

  it("syncs map updated time with the current version", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    const version1 = saveGraphAsVersion(db, map.id, graph());
    const version2 = db.createVersion({
      mapId: map.id,
      name: "版本 2",
      data: { __graph: graph() },
      baseData: { __graph: graph() },
      setCurrent: true,
    });
    expect(db.getMap(map.id)?.updated_at).toBe(version2.date);
    db.setCurrentVersion(map.id, version1.id);
    expect(db.getMap(map.id)?.updated_at).toBe(version1.date);
    db.close();
  });

  it("does not change map time when saving an editable snapshot", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    saveGraphAsVersion(db, map.id, graph());
    const before = db.getMap(map.id)?.updated_at;
    saveEditableSnapshot(db, map.id, { e0: { html: "x", text: "x" } });
    expect(db.getMap(map.id)?.updated_at).toBe(before);
    db.close();
  });

  it("keeps the latest version date in list even after switching to an older version", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    const version1 = saveGraphAsVersion(db, map.id, graph());
    const version2 = db.createVersion({
      mapId: map.id,
      name: "版本 2",
      data: { __graph: graph() },
      baseData: { __graph: graph() },
      setCurrent: true,
    });
    db.setCurrentVersion(map.id, version1.id);
    const listed = db.listMaps()[0];
    expect(listed.latest_version_date).toBe(version2.date);
    db.close();
  });

  it("renames a version", () => {
    const db = new AppDb(new Database(":memory:"));
    db.init();
    const map = db.createMap({ jobName: "产品运营" });
    const version = saveGraphAsVersion(db, map.id, graph());
    db.renameVersion(version.id, "重命名后的版本");
    expect(db.getVersion(version.id)?.name).toBe("重命名后的版本");
    db.close();
  });
});
