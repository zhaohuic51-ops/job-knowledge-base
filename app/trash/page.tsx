import { getDb } from "@/lib/db";
import TrashList from "@/components/trash/TrashList";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAccountFromSession, SESSION_COOKIE } from "@/lib/auth";

export default async function TrashPage() {
  const db = getDb();
  const account = getAccountFromSession(
    db,
    (await cookies()).get(SESSION_COOKIE)?.value,
  );
  if (!account) redirect("/login");
  const maps = db.listDeletedMaps(account.id);
  return (
    <>
      <div className="page-title">回收站</div>
      <div className="page-desc">删除的岗位 7 日内可恢复，超期将自动清理。</div>
      <div className="panel">
        <div className="panel-head">已删除岗位</div>
        <div className="panel-body">
          <TrashList maps={maps} />
        </div>
      </div>
    </>
  );
}
