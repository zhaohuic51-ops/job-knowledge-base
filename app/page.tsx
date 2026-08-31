import { getDb, MAX_MAPS_PER_USER } from "@/lib/db";
import { getDepartments } from "@/lib/departments";
import MapList from "@/components/maps/MapList";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAccountFromSession, SESSION_COOKIE } from "@/lib/auth";

export default async function Home() {
  const db = getDb();
  const account = getAccountFromSession(
    db,
    (await cookies()).get(SESSION_COOKIE)?.value,
  );
  if (!account) redirect("/login");
  const maps = db
    .listMaps(account.id)
    .filter((map) => !map.job_name.includes("E2E"));
  const departments = getDepartments(db, account.id);
  return (
    <>
      <div className="page-title">岗位列表</div>
      <div className="page-desc">所有岗位信息、最近更新与确认状态</div>
      <div className="panel">
        <div
          className="panel-head"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>岗位列表</span>
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>
            {maps.length}/{MAX_MAPS_PER_USER}
          </span>
        </div>
        <div className="panel-body">
          <MapList maps={maps} initialDepartments={departments} />
        </div>
      </div>
    </>
  );
}
