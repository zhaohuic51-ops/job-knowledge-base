"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Upload } from "lucide-react";

export default function ImportPanel() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildStatus, setRebuildStatus] = useState("");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ json: text }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      setError(
        typeof data.message === "string"
          ? `导入失败：${data.message}`
          : "导入失败：文件格式不正确",
      );
      return;
    }
    const data = (await res.json()) as { map: { id: string } };
    router.push(`/maps/${data.map.id}`);
  }

  async function rebuildIndex() {
    setRebuilding(true);
    setRebuildStatus("正在重建向量索引…");
    try {
      const res = await fetch("/api/settings/rebuild-embeddings", {
        method: "POST",
      });
      const data = (await res.json()) as {
        rebuilt?: number;
        total?: number;
        error?: string;
      };
      if (!res.ok || data.error) {
        setRebuildStatus(data.error ?? "重建失败，请稍后重试");
      } else {
        setRebuildStatus(
          `向量索引已重建：${data.rebuilt ?? 0} / ${data.total ?? 0} 个岗位`,
        );
      }
    } catch {
      setRebuildStatus("网络异常，请稍后重试");
    } finally {
      setRebuilding(false);
    }
  }

  return (
    <div className="panel">
      <div className="panel-head">JSON 导入</div>
      <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <label className="btn" style={{ alignSelf: "flex-start" }}>
          <Upload />
          选择文件
          <input
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={(event) => {
              void handleFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            className="btn btn-sm"
            disabled={rebuilding}
            onClick={() => void rebuildIndex()}
          >
            {rebuilding ? "重建中…" : "重建向量索引"}
          </button>
          {rebuildStatus && (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              {rebuildStatus}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
