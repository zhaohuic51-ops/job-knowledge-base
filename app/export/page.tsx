import { getDb } from "@/lib/db";
import { getDepartments } from "@/lib/departments";
import ExportList from "@/components/export/ExportList";
import ImportPanel from "@/components/export/ImportPanel";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAccountFromSession, SESSION_COOKIE } from "@/lib/auth";

export default async function ExportPage() {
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
      <div className="page-title">导出互通</div>
      <div className="page-desc">导出 HTML / JSON / Markdown，或从 JSON 重新导入</div>
      <div className="panel">
        <div className="panel-head">岗位导出</div>
        <div className="panel-body">
          <ExportList maps={maps} initialDepartments={departments} />
        </div>
      </div>
      <div style={{ marginTop: 16 }}>
        <ImportPanel />
      </div>
    </>
  );
}
