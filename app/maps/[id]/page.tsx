import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { getAccountFromSession, SESSION_COOKIE } from "@/lib/auth";
import { getCurrentGraph, getCurrentSnapshot } from "@/lib/graph-repo";
import {
  type EditableSnapshot,
  fieldLabel,
  fieldsToSnapshot,
  graphToFields,
  groupFieldsBySection,
  mergeSnapshotFields,
  normalizeSnapshot,
} from "@/lib/editor";
import MapWorkspace from "@/components/editor/MapWorkspace";

const SECTION_GROUPS = [
  { key: "s1", title: "§1 岗位全景信息" },
  { key: "s2", title: "§2 岗位链路区分" },
  { key: "s3", title: "§3 公司本岗位详情" },
  { key: "s4", title: "§4 简历筛选标准" },
  { key: "s5", title: "§5 信息来源与更新说明" },
];

export default async function MapDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = getDb();
  const account = getAccountFromSession(
    db,
    (await cookies()).get(SESSION_COOKIE)?.value,
  );
  if (!account) redirect("/login");
  const map = db.getMap(id, account.id);
  if (!map) notFound();

  const graph = getCurrentGraph(db, id);
  if (!graph) {
    return (
      <>
        <Link href="/" className="btn btn-sm" style={{ marginBottom: 12 }}>
          <ArrowLeft size={13} />
          退出
        </Link>
        <div className="page-title">{map.job_name}</div>
        <div className="page-desc">该岗位还没有生成内容，请先完成对话生成。</div>
      </>
    );
  }

  const fields = graphToFields(graph);
  const savedSnapshot = (getCurrentSnapshot(db, id) ?? null) as
    | EditableSnapshot
    | null;
  const currentFields = mergeSnapshotFields(fields, savedSnapshot);
  const snapshot = savedSnapshot ?? fieldsToSnapshot(fields);
  const editorSnapshot: EditableSnapshot = normalizeSnapshot({ ...snapshot });
  const grouped = groupFieldsBySection(
    currentFields,
    SECTION_GROUPS.map((group) => group.key),
  );
  const sectionGroups = SECTION_GROUPS.map((group) => ({
    ...group,
    fields: (grouped[group.key] ?? [])
      .map((eid) => currentFields.find((field) => field.eid === eid))
      .filter((field): field is NonNullable<typeof field> => Boolean(field))
      .map((field) => ({
        eid: field.eid,
        label: field.label ?? fieldLabel(field.key),
        key: field.key,
      })),
  }));
  const subtitle =
    map.status === "confirmed"
      ? ["已确认", map.company, map.department].filter(Boolean).join(" · ")
      : ["待确认", map.company, map.department].filter(Boolean).join(" · ");

  return (
    <>
      <Link href="/" className="btn btn-sm" style={{ marginBottom: 12 }}>
        <ArrowLeft size={13} />
        退出
      </Link>
      <div className="page-title">{map.job_name}</div>
      <div className="page-desc">{subtitle}</div>
      <div className="panel">
        <div className="panel-body">
          <MapWorkspace
            mapId={id}
            jobName={map.job_name}
            initialSnapshot={editorSnapshot}
            sectionGroups={sectionGroups}
          />
        </div>
      </div>
    </>
  );
}
