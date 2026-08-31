"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Version {
  id: string;
  name: string;
  date: string;
  data: string;
  base_data: string;
  is_current: number;
}

interface VersionPanelProps {
  mapId: string;
  getCurrentSnapshot?: () => Record<string, unknown> | undefined;
}

function formatVersionDate(value: string): string {
  return new Date(value).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export default function VersionPanel({
  mapId,
  getCurrentSnapshot,
}: VersionPanelProps) {
  const router = useRouter();
  const [versions, setVersions] = useState<Version[]>([]);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteMap, setConfirmDeleteMap] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/maps/${mapId}/versions`)
      .then((res) => res.json() as Promise<{ versions: Version[] }>)
      .then((data) => {
        if (!cancelled) setVersions(data.versions);
      });
    return () => {
      cancelled = true;
    };
  }, [mapId]);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/maps/${mapId}/versions`);
    const data = (await res.json()) as { versions: Version[] };
    setVersions(data.versions);
    return data.versions;
  }, [mapId]);

  async function createVersion() {
    const freshVersions = await refresh();
    const current = freshVersions.find((v) => v.is_current === 1);
    const versionName = name.trim() || `版本 ${freshVersions.length + 1}`;
    const currentData = current
      ? (JSON.parse(current.data) as Record<string, unknown>)
      : {};
    const currentBase = current
      ? (JSON.parse(current.base_data) as Record<string, unknown>)
      : {};
    const snapshot =
      getCurrentSnapshot?.() ??
      currentData.__snapshot ??
      currentBase.__snapshot ??
      {};
    let snapshotToSave = snapshot;
    try {
      const refreshRes = await fetch(`/api/refresh-s5`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mapId, snapshot: snapshotToSave }),
      });
      if (refreshRes.ok) {
        const refreshData = (await refreshRes.json()) as {
          snapshot?: Record<string, unknown>;
        };
        if (refreshData.snapshot) snapshotToSave = refreshData.snapshot;
      }
    } catch {
      // 刷新失败时继续保存原快照，不阻塞版本保存
    }
    const data = { ...currentBase, __snapshot: snapshotToSave };
    const baseData = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
    const res = await fetch(`/api/maps/${mapId}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: versionName,
        data,
        baseData,
        setCurrent: true,
      }),
    });
    if (!res.ok) {
      setError("保存版本失败，请稍后重试");
      return;
    }
    setError("");
    if (res.ok && current) {
      await fetch(`/api/maps/${mapId}/versions/${current.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restoreBase: true }),
      });
    }
    setName("");
    await refresh();
  }

  async function switchVersion(id: string) {
    await fetch(`/api/maps/${mapId}/versions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setCurrent: true }),
    });
    setError("");
    await refresh();
    window.location.reload();
  }

  async function deleteVersion(id: string) {
    const target = versions.find((version) => version.id === id);
    const res = await fetch(`/api/maps/${mapId}/versions/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("删除版本失败，请稍后重试");
      return;
    }
    setError("");
    if (target?.is_current === 1) {
      window.location.reload();
    } else {
      await refresh();
    }
  }

  async function deleteWholeMap() {
    await fetch(`/api/maps/${mapId}`, { method: "DELETE" });
    router.push("/");
  }

  function startRename(version: Version) {
    setEditingId(version.id);
    setEditName(version.name);
  }

  async function saveRename() {
    if (!editingId || !editName.trim()) return;
    const res = await fetch(`/api/maps/${mapId}/versions/${editingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editName.trim() }),
    });
    if (!res.ok) {
      setError("重命名失败，请稍后重试");
      return;
    }
    setError("");
    setEditingId(null);
    await refresh();
  }

  return (
    <div className="panel">
      <div className="panel-head">版本管理</div>
      <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {error && (
          <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="新版本名称"
            style={{ flex: 1, padding: 8, border: "1px solid var(--border-strong)", borderRadius: 8, fontSize: 13 }}
          />
          <button className="btn primary" onClick={() => void createVersion()}>
            保存并新建版本
          </button>
        </div>
        {versions.map((version) => (
          <div
            key={version.id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              padding: "8px 10px",
              border: "1px solid var(--border)",
              borderRadius: 8,
              background: version.is_current === 1 ? "var(--primary-light)" : "#fff",
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              {editingId === version.id ? (
                <input
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  autoFocus
                  style={{
                    width: "100%",
                    padding: "4px 8px",
                    border: "1px solid var(--border-strong)",
                    borderRadius: 6,
                    fontSize: 13,
                  }}
                />
              ) : (
                <span style={{ fontSize: 13, fontWeight: version.is_current === 1 ? 700 : 500 }}>
                  {version.name}
                  {version.is_current === 1 ? "（当前）" : ""}
                </span>
              )}
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                {formatVersionDate(version.date)}
              </div>
            </div>
            <span style={{ display: "flex", gap: 6 }}>
              {editingId === version.id ? (
                <>
                  <button className="btn" onClick={() => void saveRename()}>
                    保存
                  </button>
                  <button className="btn" onClick={() => setEditingId(null)}>
                    取消
                  </button>
                </>
              ) : (
                <button className="btn" onClick={() => startRename(version)}>
                  重命名
                </button>
              )}
              {version.is_current !== 1 && (
                <button className="btn" onClick={() => void switchVersion(version.id)}>
                  切换
                </button>
              )}
              <button
                className="btn"
                onClick={() => {
                  if (versions.length <= 1) {
                    setConfirmDeleteMap(true);
                  } else {
                    void deleteVersion(version.id);
                  }
                }}
              >
                {versions.length <= 1 ? "删除岗位" : "删除"}
              </button>
            </span>
          </div>
        ))}
      </div>
      {confirmDeleteMap && (
        <div
          className="modal-backdrop"
          onClick={() => setConfirmDeleteMap(false)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">删除岗位</div>
            <div className="modal-text">
              当前只有 1 个版本，删除后将删除整个岗位记录，并进入回收站，7
              日内可恢复。
            </div>
            <div className="modal-actions">
              <button
                className="btn"
                onClick={() => setConfirmDeleteMap(false)}
              >
                取消
              </button>
              <button
                className="btn danger"
                onClick={() => void deleteWholeMap()}
              >
                删除整个岗位
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
