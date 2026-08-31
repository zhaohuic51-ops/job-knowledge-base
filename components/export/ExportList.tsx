"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, FileJson, FileText } from "lucide-react";
import MapFilterBar, {
  type MapStatusFilter,
} from "@/components/maps/MapFilterBar";
import DepartmentFilterPanel from "@/components/maps/DepartmentFilterPanel";

interface MapItem {
  id: string;
  job_name: string;
  department: string;
  status: string;
  confirmed_at?: string | null;
  updated_at?: string;
  latest_version_date?: string | null;
}

interface ExportListProps {
  maps: MapItem[];
  initialDepartments?: string[];
}

function formatDateTime(value?: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function departmentKey(map: MapItem): string {
  return map.department && map.department !== "待确认" ? map.department : "";
}

export default function ExportList({
  maps,
  initialDepartments = [],
}: ExportListProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<MapStatusFilter>("all");
  const [departments, setDepartments] = useState(initialDepartments);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [error, setError] = useState("");

  async function downloadExport(mapId: string, format: string) {
    setError("");
    const res = await fetch(`/api/export?mapId=${mapId}&format=${format}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      setError(
        data.error === "not found"
          ? "导出失败：岗位不存在"
          : data.error === "no graph"
            ? "导出失败：岗位没有可导出的内容"
            : "导出失败，请稍后重试",
      );
      return;
    }
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const filenameMatch = disposition.match(/filename\*=UTF-8''([^;]+)/);
    const filename = filenameMatch
      ? decodeURIComponent(filenameMatch[1])
      : `岗位图谱-${mapId}.${format}`;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const keyword = query.trim().toLowerCase();
  const filtered = maps.filter((map) => {
    const matchesStatus =
      status === "all" ||
      (status === "confirmed"
        ? map.status === "confirmed"
        : map.status !== "confirmed");
    const matchesKeyword =
      !keyword || map.job_name.toLowerCase().includes(keyword);
    const matchesDepartment =
      selectedDepartments.length === 0 ||
      selectedDepartments.includes(departmentKey(map));
    return matchesStatus && matchesKeyword && matchesDepartment;
  });

  async function addDepartment(name: string) {
    const res = await fetch("/api/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const data = (await res.json()) as { departments: string[] };
      setDepartments(data.departments);
      return data.departments;
    }
    return departments;
  }

  if (!maps.length) {
    return <div style={{ color: "var(--muted)", fontSize: 13 }}>暂无岗位。</div>;
  }

  return (
    <div>
      <MapFilterBar
        query={query}
        status={status}
        onQueryChange={setQuery}
        onStatusChange={setStatus}
      />
      {error && (
        <div style={{ color: "var(--red)", fontSize: 13, marginBottom: 10 }}>
          {error}
        </div>
      )}
      <div style={{ marginBottom: 12 }}>
        <DepartmentFilterPanel
          departments={departments}
          selected={selectedDepartments}
          onSelectedChange={setSelectedDepartments}
          onAddDepartment={addDepartment}
          showAddButton={false}
        />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.length === 0 ? (
          <div style={{ color: "var(--muted)", fontSize: 13 }}>
            未找到匹配岗位
          </div>
        ) : (
          filtered.map((map) => {
            const confirmed = map.status === "confirmed";
            const department = departmentKey(map);
            return (
              <div
                key={map.id}
                className="export-row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    minWidth: 0,
                    flexWrap: "wrap",
                  }}
                >
                  <Link href={`/maps/${map.id}`} className="job-name">
                    {map.job_name}
                  </Link>
                  <span className="dept-tag">{department || "未分类"}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: confirmed ? "#14532d" : "#92400e",
                      background: confirmed
                        ? "var(--green-light)"
                        : "var(--amber-light)",
                      borderRadius: "999px",
                      padding: "2px 8px",
                    }}
                  >
                    {confirmed ? "已确认" : "待确认"}
                  </span>
                  {(map.latest_version_date || map.updated_at) && (
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>
                      最后更改{" "}
                      {formatDateTime(map.latest_version_date || map.updated_at)}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="btn"
                    onClick={() => void downloadExport(map.id, "html")}
                  >
                    <Download />
                    导出 HTML
                  </button>
                  <button
                    className="btn"
                    onClick={() => void downloadExport(map.id, "json")}
                  >
                    <FileJson />
                    导出 JSON
                  </button>
                  <button
                    className="btn"
                    onClick={() => void downloadExport(map.id, "md")}
                  >
                    <FileText />
                    导出 Markdown
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
