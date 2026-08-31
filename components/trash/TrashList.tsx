"use client";

import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";

interface MapItem {
  id: string;
  job_name: string;
  deleted_at?: string | null;
}

function formatDeletedAt(value?: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function TrashList({ maps }: { maps: MapItem[] }) {
  const [items, setItems] = useState(maps);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MapItem | null>(null);

  async function restoreMap(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/maps/${id}/restore`, { method: "POST" });
      if (res.ok) {
        setItems((prev) => prev.filter((map) => map.id !== id));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function confirmPermanentDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    try {
      const res = await fetch(`/api/maps/${target.id}?permanent=1`, {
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

  if (!items.length) {
    return (
      <div style={{ color: "var(--muted)", fontSize: 13 }}>
        回收站暂无内容。
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {items.map((map) => (
        <div
          key={map.id}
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
          <div style={{ minWidth: 0 }}>
            <span className="job-name">{map.job_name}</span>
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 2 }}>
              删除于 {formatDeletedAt(map.deleted_at)}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-sm"
              disabled={busyId === map.id}
              onClick={() => void restoreMap(map.id)}
            >
              <RotateCcw size={13} />
              恢复
            </button>
            <button
              className="btn btn-sm danger"
              disabled={busyId === map.id}
              onClick={() => setDeleteTarget(map)}
            >
              <Trash2 size={13} />
              彻底删除
            </button>
          </div>
        </div>
      ))}
      {deleteTarget && (
        <div
          className="modal-backdrop"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">彻底删除岗位</div>
            <div className="modal-text">
              确定彻底删除「{deleteTarget.job_name}」吗？删除后无法恢复。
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
                onClick={() => void confirmPermanentDelete()}
              >
                {busyId === deleteTarget.id ? "删除中" : "彻底删除"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
