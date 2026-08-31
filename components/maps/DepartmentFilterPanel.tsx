"use client";

import { useEffect, useRef, useState } from "react";
import { Folder, Plus } from "lucide-react";

interface DepartmentFilterPanelProps {
  departments: string[];
  selected: string[];
  onSelectedChange: (value: string[]) => void;
  onAddDepartment: (name: string) => Promise<string[]> | string[];
  showAddButton?: boolean;
}

export default function DepartmentFilterPanel({
  departments,
  selected,
  onSelectedChange,
  onAddDepartment,
  showAddButton = true,
}: DepartmentFilterPanelProps) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      if (
        toolbarRef.current &&
        !toolbarRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function toggle(value: string) {
    onSelectedChange(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  }

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onAddDepartment(name.trim());
      setName("");
      setAdding(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        ref={toolbarRef}
        style={{ display: "flex", gap: 8, alignItems: "center" }}
      >
        <div style={{ position: "relative" }}>
          <button
            className={`btn btn-sm${selected.length ? " active-filter" : ""}`}
            onClick={() => setOpen((value) => !value)}
          >
            <Folder size={13} />
            部门筛选
            {selected.length ? `（${selected.length}）` : ""}
          </button>
          {open && (
            <div className="filter-popover">
              <label className="filter-check">
                <input
                  type="checkbox"
                  checked={selected.includes("")}
                  onChange={() => toggle("")}
                />
                未分类
              </label>
              {departments.map((department) => (
                <label key={department} className="filter-check">
                  <input
                    type="checkbox"
                    checked={selected.includes(department)}
                    onChange={() => toggle(department)}
                  />
                  {department}
                </label>
              ))}
              {selected.length > 0 && (
                <button
                  className="btn btn-sm"
                  onClick={() => onSelectedChange([])}
                >
                  清除筛选
                </button>
              )}
            </div>
          )}
        </div>
        {showAddButton && (
          <button
            className="btn btn-sm"
            onClick={() => {
              setName("");
              setAdding(true);
            }}
          >
            <Plus size={13} />
            添加部门
          </button>
        )}
      </div>
      {adding && (
        <div className="modal-backdrop" onClick={() => setAdding(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">添加部门</div>
            <div className="modal-text">
              输入部门名称，之后归类岗位时可以直接选择。
            </div>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="输入部门名称"
              autoFocus
              style={{
                width: "100%",
                padding: 10,
                border: "1px solid var(--border-strong)",
                borderRadius: 8,
                fontSize: 13,
              }}
            />
            <div className="modal-actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                取消
              </button>
              <button
                className="btn primary"
                disabled={busy || !name.trim()}
                onClick={() => void save()}
              >
                {busy ? "保存中" : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
