"use client";

import { useState } from "react";
import { Check, ExternalLink, Folder, Trash2 } from "lucide-react";
import MapFilterBar, {
  type MapStatusFilter,
} from "@/components/maps/MapFilterBar";
import DepartmentFilterPanel from "@/components/maps/DepartmentFilterPanel";

interface MapItem {
  id: string;
  job_name: string;
  company: string;
  department: string;
  status: string;
  confirmed_at?: string | null;
  updated_at?: string;
  latest_version_date?: string | null;
}

interface MapListProps {
  maps: MapItem[];
  initialDepartments?: string[];
}

const PAGE_SIZE = 50;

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

export default function MapList({
  maps,
  initialDepartments = [],
}: MapListProps) {
  const [items, setItems] = useState(maps);
  const [departments, setDepartments] = useState(initialDepartments);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<MapStatusFilter>("all");
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MapItem | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [categorizeIds, setCategorizeIds] = useState<string[] | null>(null);
  const [categorizeLabel, setCategorizeLabel] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const [departmentInput, setDepartmentInput] = useState("");
  const [page, setPage] = useState(1);

  const keyword = query.trim().toLowerCase();
  const filtered = items.filter((map) => {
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
  const allFilteredSelected =
    filtered.length > 0 &&
    filtered.every((map) => selectedIds.includes(map.id));
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  async function confirmMap(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/maps/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "confirmed" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { map: MapItem };
        setItems((prev) =>
          prev.map((map) =>
            map.id === id
              ? {
                  ...map,
                  status: "confirmed",
                  confirmed_at: data.map.confirmed_at,
                }
              : map,
          ),
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    try {
      const res = await fetch(`/api/maps/${target.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setItems((prev) => prev.filter((map) => map.id !== target.id));
        setDeleteTarget(null);
      }
    } finally {
      setBusyId(null);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((selected) => selected !== id)
        : [...prev, id],
    );
  }

  async function confirmSelected() {
    const ids = [...selectedIds];
    setBusyId("bulk");
    try {
      for (const id of ids) {
        await fetch(`/api/maps/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "confirmed" }),
        });
        setItems((prev) =>
          prev.map((map) =>
            map.id === id
              ? {
                  ...map,
                  status: "confirmed",
                  confirmed_at: new Date().toISOString(),
                }
              : map,
          ),
        );
      }
      setSelectedIds([]);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmBulkDelete() {
    const ids = [...selectedIds];
    setBusyId("bulk");
    try {
      for (const id of ids) {
        await fetch(`/api/maps/${id}`, { method: "DELETE" });
      }
      setItems((prev) => prev.filter((map) => !ids.includes(map.id)));
      setSelectedIds([]);
      setBulkDelete(false);
    } finally {
      setBusyId(null);
    }
  }

  function openCategorize(map: MapItem) {
    setCategorizeIds([map.id]);
    setCategorizeLabel(map.job_name);
    setSelectedDepartment(departmentKey(map));
    setDepartmentInput("");
  }

  async function saveCategorization() {
    if (!categorizeIds?.length) return;
    const department = departmentInput.trim() || selectedDepartment;
    setBusyId("bulk");
    try {
      let nextDepartments = departments;
      if (department && !departments.includes(department)) {
        const res = await fetch("/api/departments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: department }),
        });
        if (res.ok) {
          const data = (await res.json()) as { departments: string[] };
          nextDepartments = data.departments;
          setDepartments(nextDepartments);
        }
      }
      for (const id of categorizeIds) {
        await fetch(`/api/maps/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ department }),
        });
        setItems((prev) =>
          prev.map((map) =>
            map.id === id ? { ...map, department } : map,
          ),
        );
      }
      setCategorizeIds(null);
      setSelectedIds([]);
    } finally {
      setBusyId(null);
    }
  }

  function openBulkCategorize() {
    setCategorizeIds([...selectedIds]);
    setCategorizeLabel(`${selectedIds.length} 个岗位`);
    setSelectedDepartment("");
    setDepartmentInput("");
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      const filteredIds = new Set(filtered.map((map) => map.id));
      setSelectedIds((prev) =>
        prev.filter((id) => !filteredIds.has(id)),
      );
    } else {
      setSelectedIds(filtered.map((map) => map.id));
    }
  }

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

  if (!items.length) {
    return (
      <div style={{ color: "var(--muted)", fontSize: 13 }}>
        暂无岗位，点击「新建岗位」开始生成。
      </div>
    );
  }

  return (
    <div>
      <MapFilterBar
        query={query}
        status={status}
        onQueryChange={setQuery}
        onStatusChange={setStatus}
        actions={
          <DepartmentFilterPanel
            departments={departments}
            selected={selectedDepartments}
            onSelectedChange={setSelectedDepartments}
            onAddDepartment={addDepartment}
          />
        }
      />
      {filtered.length > 0 && (
        <button
          className="btn btn-sm"
          style={{ marginBottom: 12 }}
          onClick={() => toggleSelectAllFiltered()}
        >
          {allFilteredSelected ? "取消全选当前结果" : "全选当前结果"}
        </button>
      )}
      {selectedIds.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 12,
            padding: "8px 10px",
            background: "var(--primary-light)",
            border: "1px solid var(--primary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700 }}>
            已选 {selectedIds.length} 个岗位
          </span>
          <button className="btn btn-sm" onClick={() => openBulkCategorize()}>
            <Folder size={13} />
            归类
          </button>
          <button
            className="btn btn-sm primary"
            onClick={() => void confirmSelected()}
          >
            <Check size={13} />
            确认
          </button>
          <button
            className="btn btn-sm danger"
            onClick={() => setBulkDelete(true)}
          >
            <Trash2 size={13} />
            删除
          </button>
          <button className="btn btn-sm" onClick={() => setSelectedIds([])}>
            取消选择
          </button>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {filtered.length === 0 ? (
          <div style={{ color: "var(--muted)", fontSize: 13 }}>
            未找到匹配岗位
          </div>
        ) : (
          paged.map((map) => {
            const confirmed = map.status === "confirmed";
            const department = departmentKey(map);
            return (
              <div
                key={map.id}
                className="map-row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                  fontSize: 14,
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
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(map.id)}
                    onChange={() => toggleSelect(map.id)}
                  />
                  <a
                    href={`/maps/${map.id}`}
                    className="job-name"
                  >
                    {map.job_name}
                  </a>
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
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    className="btn btn-sm"
                    disabled={busyId === map.id}
                    onClick={() => openCategorize(map)}
                  >
                    <Folder size={13} />
                    归类
                  </button>
                  <a
                    className="btn btn-sm"
                    href={`/api/export?mapId=${map.id}&format=html&inline=1`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={13} />
                    打开 HTML
                  </a>
                  {confirmed ? (
                    <button className="btn btn-sm success" disabled>
                      <Check size={13} />
                      已确认
                    </button>
                  ) : (
                    <button
                      className="btn btn-sm primary"
                      disabled={busyId === map.id}
                      onClick={() => void confirmMap(map.id)}
                    >
                      {busyId === map.id ? "确认中" : "确认"}
                    </button>
                  )}
                  <button
                    className="btn btn-sm danger"
                    disabled={busyId === map.id}
                    onClick={() => setDeleteTarget(map)}
                  >
                    <Trash2 size={13} />
                    删除
                  </button>
                </div>
              </div>
            );
          })
        )}
        {filtered.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              marginTop: 12,
              fontSize: 13,
              color: "var(--muted)",
            }}
          >
            <button
              className="btn btn-sm"
              disabled={safePage <= 1}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            >
              上一页
            </button>
            <span>第 {safePage}/{totalPages} 页</span>
            <button
              className="btn btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
            >
              下一页
            </button>
          </div>
        )}
      </div>
      {deleteTarget && (
        <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">删除岗位</div>
            <div className="modal-text">
              确定删除「{deleteTarget.job_name}」吗？删除后 7 日内可在回收站恢复。
            </div>
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busyId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
              >
                取消
              </button>
              <button
                className="btn danger"
                disabled={busyId === deleteTarget.id}
                onClick={() => void confirmDelete()}
              >
                {busyId === deleteTarget.id ? "删除中" : "删除"}
              </button>
            </div>
          </div>
        </div>
      )}
      {bulkDelete && (
        <div className="modal-backdrop" onClick={() => setBulkDelete(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">删除选中的岗位</div>
            <div className="modal-text">
              确定删除选中的 {selectedIds.length} 个岗位吗？删除后 7 日内可在回收站恢复。
            </div>
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busyId === "bulk"}
                onClick={() => setBulkDelete(false)}
              >
                取消
              </button>
              <button
                className="btn danger"
                disabled={busyId === "bulk"}
                onClick={() => void confirmBulkDelete()}
              >
                {busyId === "bulk" ? "删除中" : "删除"}
              </button>
            </div>
          </div>
        </div>
      )}
      {categorizeIds && (
        <div
          className="modal-backdrop"
          onClick={() => setCategorizeIds(null)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">归类岗位</div>
            <div className="modal-text">
              为「{categorizeLabel}」选择部门，或输入新部门。
            </div>
            <div className="dept-options">
              <button
                type="button"
                className={`dept-option${!selectedDepartment && !departmentInput.trim() ? " active" : ""}`}
                onClick={() => {
                  setSelectedDepartment("");
                  setDepartmentInput("");
                }}
              >
                未分类
              </button>
              {departments.map((department) => (
                <button
                  key={department}
                  type="button"
                  className={`dept-option${selectedDepartment === department && !departmentInput.trim() ? " active" : ""}`}
                  onClick={() => {
                    setSelectedDepartment(department);
                    setDepartmentInput("");
                  }}
                >
                  {department}
                </button>
              ))}
            </div>
            <input
              value={departmentInput}
              onChange={(event) => setDepartmentInput(event.target.value)}
              placeholder="输入新部门"
              style={{
                width: "100%",
                marginTop: 12,
                padding: 10,
                border: "1px solid var(--border-strong)",
                borderRadius: 8,
                fontSize: 13,
              }}
            />
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busyId === "bulk"}
                onClick={() => setCategorizeIds(null)}
              >
                取消
              </button>
              <button
                className="btn primary"
                disabled={busyId === "bulk"}
                onClick={() => void saveCategorization()}
              >
                {busyId === "bulk" ? "保存中" : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
