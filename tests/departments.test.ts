import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { AppDb } from "@/lib/db";
import { addDepartment, getDepartments } from "@/lib/departments";

function makeDb() {
  const db = new AppDb(new Database(":memory:"));
  db.init();
  return db;
}

describe("departments", () => {
  it("seeds the fixed list from existing map departments", () => {
    const db = makeDb();
    db.createMap({
      ownerId: "default",
      jobName: "产品运营",
      department: "增长运营",
    });
    expect(getDepartments(db, "default")).toEqual(["增长运营"]);
    db.close();
  });

  it("adds a new department and keeps the list fixed", () => {
    const db = makeDb();
    db.createMap({ ownerId: "default", jobName: "产品运营" });
    const departments = addDepartment(db, "增长运营", "default");
    expect(departments).toEqual(["增长运营"]);
    expect(getDepartments(db, "default")).toEqual(["增长运营"]);
    expect(addDepartment(db, "增长运营", "default")).toEqual(["增长运营"]);
    db.close();
  });
});
