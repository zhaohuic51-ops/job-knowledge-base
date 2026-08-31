"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Plus, Trash2 } from "lucide-react";
import { canOptimizeField } from "@/lib/optimize";
import { isLikelyTruncated } from "@/lib/truncation";
import {
  clearUnsavedSnapshot,
  setUnsavedSnapshot,
} from "@/lib/unsaved";

export type SnapshotEntry =
  | {
      html: string;
      text: string;
      section?: string;
      key?: string;
      label?: string;
      userEdited?: boolean;
    }
  | string;

export interface SectionField {
  eid: string;
  label: string;
  key?: string;
}

export interface SectionGroup {
  key: string;
  title: string;
  fields: SectionField[];
}

export interface GraphEditorHandle {
  save: () => Promise<void>;
  getSnapshot: () => Record<string, SnapshotEntry>;
}

interface GraphEditorProps {
  mapId: string;
  jobName: string;
  initialSnapshot: Record<string, SnapshotEntry>;
  sectionGroups: SectionGroup[];
}

const GraphEditor = forwardRef<GraphEditorHandle, GraphEditorProps>(
  function GraphEditor(
    { mapId, jobName, initialSnapshot, sectionGroups },
    ref,
  ) {
    const [snapshot, setSnapshot] = useState(initialSnapshot);
    const [groups, setGroups] = useState(sectionGroups);
    const [savedAt, setSavedAt] = useState<string | null>(null);
    const [optimizingKey, setOptimizingKey] = useState<string | null>(null);
    const [optimizingEid, setOptimizingEid] = useState<string | null>(null);
    const [optimizeResult, setOptimizeResult] = useState<{
      groupKey: string;
      changes: Array<{
        eid: string;
        label: string;
        original: string;
        optimized: string;
      }>;
    } | null>(null);
    const [optimizeResolved, setOptimizeResolved] = useState<
      Record<string, "apply" | "keep">
    >({});
    const [optimizeError, setOptimizeError] = useState<{
      groupKey: string;
      message: string;
    } | null>(null);
    const [focusedEid, setFocusedEid] = useState<string | null>(null);
    const truncatedStorageKey = `truncated-confirmed:${mapId}`;
    const [confirmedTruncated, setConfirmedTruncated] = useState<Set<string>>(
      () => new Set(),
    );
    const customCounter = useRef(0);
    const fieldRefs = useRef<Record<string, HTMLDivElement | null>>({});

    const save = useCallback(async () => {
      try {
        const res = await fetch(`/api/maps/${mapId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ snapshot }),
        });
        if (res.ok) {
          setSavedAt(new Date().toLocaleTimeString());
          clearUnsavedSnapshot(mapId);
        }
      } catch {
        // keep editing state; next autosave will retry
      }
    }, [mapId, snapshot]);

    useImperativeHandle(
      ref,
      () => ({ save, getSnapshot: () => snapshot }),
      [save, snapshot],
    );

    useEffect(() => {
      try {
        const parsed = JSON.parse(
          localStorage.getItem(truncatedStorageKey) ?? "[]",
        );
        if (Array.isArray(parsed)) {
          setConfirmedTruncated(new Set(parsed));
        }
      } catch {
        // ignore malformed local data
      }
    }, [truncatedStorageKey]);

    useEffect(() => {
      setUnsavedSnapshot(mapId, snapshot as Record<string, unknown>);
    }, [mapId, snapshot]);

    function handleInput(
      groupKey: string,
      eid: string,
      defaultLabel: string,
      html: string,
      text: string,
    ) {
      setSnapshot((prev) => {
        const current = prev[eid];
        const base: { section?: string; key?: string; label?: string } =
          typeof current === "object" ? current : {};
        return {
          ...prev,
          [eid]: {
            ...base,
            html,
            text,
            section: base.section ?? groupKey,
            label: base.label ?? defaultLabel,
            userEdited: true,
          },
        };
      });
    }

    function handleLabelInput(eid: string, label: string) {
      setSnapshot((prev) => {
        const current = prev[eid];
        if (typeof current === "string") {
          return {
            ...prev,
            [eid]: { html: current, text: current, label },
          };
        }
        return { ...prev, [eid]: { ...current, label } };
      });
    }

    function selectPendingText(element: HTMLElement, text: string) {
      const haystack = text || element.textContent || "";
      if (!haystack.includes("待确认") && !haystack.includes("待完善")) return;
      const selection = window.getSelection();
      if (!selection) return;
      const range = document.createRange();
      const walker = document.createTreeWalker(
        element,
        NodeFilter.SHOW_TEXT,
      );
      let node = walker.nextNode() as Text | null;
      let offset = 0;
      while (node) {
        const index = node.data.indexOf("待确认");
        if (index >= 0) {
          range.setStart(node, offset + index);
          range.setEnd(node, offset + index + 3);
          selection.removeAllRanges();
          selection.addRange(range);
          return;
        }
        offset += node.data.length;
        node = walker.nextNode() as Text | null;
      }
    }

    function clearEditedSpanColor(element: HTMLElement, text: string) {
      if (text.includes("待确认") || text.includes("待完善")) return;
      element.querySelectorAll("span").forEach((span) => {
        span.style.color = "";
      });
    }

    function addField(groupKey: string) {
      customCounter.current += 1;
      const eid = `custom_${Date.now()}_${customCounter.current}`;
      const label = `新增内容 ${customCounter.current}`;
      setGroups((prev) =>
        prev.map((group) =>
          group.key === groupKey
            ? { ...group, fields: [...group.fields, { eid, label }] }
            : group,
        ),
      );
      setSnapshot((prev) => ({
        ...prev,
        [eid]: {
          html: "",
          text: "",
          section: groupKey,
          key: `custom_${eid}`,
          fid: `custom::${eid}::0`,
          label,
        },
      }));
    }

    function optimizableFields(group: SectionGroup) {
      return group.fields.filter((field) => {
        if (
          !canOptimizeField({
            section: group.key,
            key: field.key ?? field.eid,
            label: field.label,
          })
        ) {
          return false;
        }
        const entry = snapshot[field.eid];
        const text = typeof entry === "string" ? entry : entry?.text ?? "";
        return Boolean(text.trim());
      });
    }

    const isFieldPending = useCallback(
      (eid: string, key?: string, label?: string) => {
        if (key === "disclaimer" || (label && /免责声明/.test(label))) {
          return false;
        }
        const entry = snapshot[eid];
        const text = typeof entry === "string" ? entry : entry?.text ?? "";
        return !text.trim() || /待确认|待完善/.test(text);
      },
      [snapshot],
    );

    function highlightPending(text: string) {
      const escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
        .replace(/\r?\n/g, "<br>");
      return escaped.replace(
        /(待确认|待完善)/g,
        '<span style="color:#f59e0b;font-weight:600">$1</span>',
      );
    }

    function escapeHtml(value: string) {
      return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    useLayoutEffect(() => {
      for (const group of groups) {
        for (const field of group.fields) {
          const el = fieldRefs.current[field.eid];
          if (!el || document.activeElement === el) continue;
          const entry = snapshot[field.eid];
          const text = typeof entry === "string" ? entry : entry?.text ?? "";
          const label =
            (typeof entry === "object" && entry.label) ||
            field.label ||
            "";
          let html = "";
          if (!text.trim()) {
            html = isFieldPending(field.eid, field.key, label)
              ? highlightPending("待确认")
              : "";
          } else if (isFieldPending(field.eid, field.key, label)) {
            html = highlightPending(text);
          } else {
            html = escapeHtml(text).replace(/\r?\n/g, "<br>");
          }
          if (el.innerHTML !== html) el.innerHTML = html;
        }
      }
    }, [snapshot, focusedEid, groups, isFieldPending]);

    async function runOptimize(
      groupKey: string,
      fields: Array<{ eid: string; label: string; text: string }>,
      fieldEid?: string,
    ) {
      setOptimizeError(null);
      if (fieldEid) {
        setOptimizingEid(fieldEid);
      } else {
        setOptimizingKey(groupKey);
      }
      try {
        const res = await fetch("/api/optimize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobName, fields }),
        });
        const raw = await res.text();
        let data: {
          fields?: Array<{ eid: string; text: string }>;
          error?: string;
        } = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          data = {};
        }
        if (!res.ok || !data.fields) {
          setOptimizeError({
            groupKey,
            message:
              data.error ?? `AI 请求失败（${res.status}），请稍后重试`,
          });
          return;
        }
        const optimizedFields = data.fields;
        if (optimizedFields) {
          const changes = optimizedFields
            .map((field) => {
              const entry = snapshot[field.eid];
              const original =
                typeof entry === "string" ? entry : entry?.text ?? "";
              const storedLabel =
                typeof entry === "object" ? entry.label : undefined;
              return {
                eid: field.eid,
                label:
                  storedLabel ||
                  (fields.find((f) => f.eid === field.eid)?.label ??
                    field.eid),
                original,
                optimized: field.text,
              };
            })
            .filter((change) => change.optimized !== change.original);
          setOptimizeResult({ groupKey, changes });
          setOptimizeResolved({});
        }
      } catch {
        setOptimizeError({
          groupKey,
          message: "网络异常，请检查连接后重试",
        });
      } finally {
        setOptimizingKey(null);
        setOptimizingEid(null);
      }
    }

    function optimizeGroup(groupKey: string) {
      const group = groups.find((item) => item.key === groupKey);
      if (!group) return;
      const fields = optimizableFields(group).map((field) => {
        const entry = snapshot[field.eid];
        return {
          eid: field.eid,
          label: field.label,
          text: typeof entry === "string" ? entry : entry?.text ?? "",
        };
      });
      if (!fields.length) return;
      void runOptimize(groupKey, fields);
    }

    function optimizeField(groupKey: string, field: SectionField) {
      if (
        !canOptimizeField({
          section: groupKey,
          key: field.key ?? field.eid,
          label: field.label,
        })
      ) {
        return;
      }
      const entry = snapshot[field.eid];
      void runOptimize(
        groupKey,
        [
          {
            eid: field.eid,
            label: field.label,
            text: typeof entry === "string" ? entry : entry?.text ?? "",
          },
        ],
        field.eid,
      );
    }

    function applyOptimizedField(eid: string, text: string) {
      setSnapshot((prev) => {
        const current = prev[eid];
        const next = { ...prev };
        next[eid] =
          typeof current === "string"
            ? { html: text, text, userEdited: true }
            : { ...current, html: text, text, userEdited: true };
        return next;
      });
      setOptimizeResolved((prev) => ({ ...prev, [eid]: "apply" }));
    }

    function keepOriginalField(eid: string) {
      setOptimizeResolved((prev) => ({ ...prev, [eid]: "keep" }));
    }

    function applyAllOptimized() {
      if (!optimizeResult) return;
      setSnapshot((prev) => {
        const next = { ...prev };
        for (const change of optimizeResult.changes) {
          const current = next[change.eid];
          next[change.eid] =
            typeof current === "string"
              ? { html: change.optimized, text: change.optimized }
              : { ...current, html: change.optimized, text: change.optimized };
        }
        return next;
      });
      setOptimizeResolved((prev) => {
        const next = { ...prev };
        for (const change of optimizeResult.changes) {
          next[change.eid] = "apply";
        }
        return next;
      });
    }

    function cancelAllOptimized() {
      if (!optimizeResult) return;
      setSnapshot((prev) => {
        const next = { ...prev };
        for (const change of optimizeResult.changes) {
          const current = next[change.eid];
          next[change.eid] =
            typeof current === "string"
              ? { html: change.original, text: change.original }
              : { ...current, html: change.original, text: change.original };
        }
        return next;
      });
      setOptimizeResolved((prev) => {
        const next = { ...prev };
        for (const change of optimizeResult.changes) {
          next[change.eid] = "keep";
        }
        return next;
      });
    }

    function removeField(eid: string) {
      setGroups((prev) =>
        prev.map((group) => ({
          ...group,
          fields: group.fields.filter((field) => field.eid !== eid),
        })),
      );
      setSnapshot((prev) => {
        const next = { ...prev };
        delete next[eid];
        return next;
      });
    }

    function markTruncatedComplete(eid: string) {
      setConfirmedTruncated((prev) => {
        const next = new Set(prev);
        next.add(eid);
        localStorage.setItem(
          truncatedStorageKey,
          JSON.stringify([...next]),
        );
        return next;
      });
    }

    return (
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <div style={{ fontSize: 20, fontWeight: 800 }}>编辑</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              {savedAt ? `上次保存 ${savedAt}` : "尚未保存"}
            </span>
            <button className="btn primary" onClick={() => void save()}>
              立即保存
            </button>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {groups.map((group) => (
            <div key={group.key} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius-sm)" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 14px",
                  fontSize: 13,
                  fontWeight: 800,
                  color: "var(--primary-dark)",
                  background: "var(--primary-light)",
                  borderBottom: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm) var(--radius-sm) 0 0",
                }}
              >
                <span>{group.title}</span>
                {group.key === "s6" ? (
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>
                    固定内容
                  </span>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      gap: 6,
                      alignItems: "center",
                    }}
                  >
                    {group.key === "s3" && (
                      <button
                        className="btn btn-sm"
                        data-optimize-group={group.key}
                        disabled={
                          optimizingKey !== null ||
                          optimizingEid !== null ||
                          optimizableFields(group).length === 0
                        }
                        onClick={() => void optimizeGroup(group.key)}
                      >
                        {optimizingKey === group.key
                          ? "润色中"
                          : "一键AI润色"}
                      </button>
                    )}
                    <button
                      className="btn btn-sm"
                      onClick={() => addField(group.key)}
                    >
                      <Plus size={13} />
                      添加文字框
                    </button>
                  </div>
                )}
              </div>
              {optimizeResult?.groupKey === group.key &&
                (() => {
                  const remaining = optimizeResult.changes.filter(
                    (change) => !optimizeResolved[change.eid],
                  ).length;
                  return (
                    <div
                      style={{
                        padding: "10px 14px",
                        borderBottom: "1px solid var(--border)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--green)",
                          }}
                        >
                          AI 润色结果（{optimizeResult.changes.length} 项）
                        </span>
                        {remaining > 0 ? (
                          <span
                            style={{
                              fontSize: 12,
                              color: "#92400e",
                              background: "var(--amber-light)",
                              borderRadius: 999,
                              padding: "2px 8px",
                            }}
                          >
                            还有 {remaining} 项未操作
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: 12,
                              color: "var(--green)",
                            }}
                          >
                            已全部处理
                          </span>
                        )}
                        {optimizeResult.changes.length > 0 && (
                          <>
                            <button
                              className="btn btn-sm primary"
                              onClick={() => applyAllOptimized()}
                            >
                              全部更改
                            </button>
                            <button
                              className="btn btn-sm"
                              onClick={() => cancelAllOptimized()}
                            >
                              取消更改
                            </button>
                          </>
                        )}
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            if (remaining > 0) return;
                            setOptimizeResult(null);
                            setOptimizeError(null);
                            setOptimizeResolved({});
                          }}
                        >
                          完成
                        </button>
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--muted)",
                        }}
                      >
                        仅基于已有内容优化措辞，未新增或删除事实。
                      </div>
                      {optimizeResult.changes.length === 0 && (
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>
                          AI 润色完成，未发现需要调整的内容。
                        </div>
                      )}
                      {optimizeResult.changes.map((change) => {
                          const resolved = optimizeResolved[change.eid];
                          return (
                            <div
                              key={change.eid}
                              style={{
                                border: "1px solid var(--border)",
                                borderRadius: 8,
                                padding: 10,
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              <div style={{ fontWeight: 700 }}>
                                {change.label}
                              </div>
                              <div style={{ fontSize: 13 }}>
                                原文：{change.original || "（空）"}
                              </div>
                              <div style={{ fontSize: 13 }}>
                                修改后：{change.optimized}
                              </div>
                              <div
                                style={{
                                  display: "flex",
                                  gap: 6,
                                  alignItems: "center",
                                }}
                              >
                                <button
                                  className="btn btn-sm primary"
                                  disabled={resolved === "apply" || resolved === "keep"}
                                  onClick={() =>
                                    applyOptimizedField(
                                      change.eid,
                                      change.optimized,
                                    )
                                  }
                                >
                                  更改内容
                                </button>
                                <button
                                  className="btn btn-sm"
                                  disabled={resolved === "apply" || resolved === "keep"}
                                  onClick={() =>
                                    keepOriginalField(change.eid)
                                  }
                                >
                                  保留原文
                                </button>
                                {resolved === "apply" && (
                                  <span
                                    style={{
                                      fontSize: 12,
                                      color: "var(--green)",
                                    }}
                                  >
                                    已采用修改
                                  </span>
                                )}
                                {resolved === "keep" && (
                                  <span
                                    style={{
                                      fontSize: 12,
                                      color: "var(--muted)",
                                    }}
                                  >
                                    已保留原文
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  );
                })()}
              {optimizeError?.groupKey === group.key && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderBottom: "1px solid var(--border)",
                    fontSize: 13,
                    color: "#b91c1c",
                    background: "#fef2f2",
                  }}
                >
                  AI 润色失败：{optimizeError.message}
                </div>
              )}
              {(optimizingKey === group.key ||
                (optimizingEid !== null &&
                  group.fields.some(
                    (field) => field.eid === optimizingEid,
                  ))) && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderBottom: "1px solid var(--border)",
                    fontSize: 13,
                    color: "var(--primary-dark)",
                    background: "var(--primary-light)",
                  }}
                >
                  AI 润色中，请稍候…
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14 }}>
                {group.fields.length ? (
                  group.fields.map((field) => {
                    const entry = snapshot[field.eid];
                    if (!entry) return null;
                    const meta: { label?: string } =
                      typeof entry === "object" ? entry : {};
                    const label = meta.label || field.label || "新增内容";
                    const text =
                      typeof entry === "string"
                        ? entry
                        : (entry as { text: string }).text;
                    const isPending = isFieldPending(
                      field.eid,
                      field.key,
                      label,
                    );
                    return (
                      <div
                        key={field.eid}
                        style={{
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius-sm)",
                          overflow: "hidden",
                        }}
                      >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              padding: "6px 10px",
                              background: isPending
                                ? "var(--amber-light)"
                                : "var(--gray-50, #f9fafb)",
                              borderBottom: "1px solid var(--border)",
                            }}
                        >
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onInput={(event) =>
                              !event.nativeEvent.isComposing &&
                              handleLabelInput(
                                field.eid,
                                event.currentTarget.textContent ?? "",
                              )
                            }
                            style={{
                              flex: 1,
                              fontSize: 12,
                              fontWeight: 800,
                              color: "var(--primary-dark)",
                              outline: "none",
                              minWidth: 0,
                            }}
                          >
                            {label}
                          </div>
                          {group.key === "s3" &&
                            canOptimizeField({
                              section: group.key,
                              key: field.key ?? field.eid,
                              label,
                            }) && (
                            <button
                              className="btn btn-sm"
                              data-optimize-field={field.eid}
                              disabled={
                                optimizingKey !== null ||
                                optimizingEid !== null ||
                                !text
                              }
                              onClick={() =>
                                void optimizeField(group.key, field)
                              }
                            >
                              {optimizingEid === field.eid
                                ? "润色中"
                                : "AI 润色"}
                              </button>
                          )}
                          {isLikelyTruncated(text) &&
                            !confirmedTruncated.has(field.eid) && (
                              <button
                                className="btn btn-sm"
                                onClick={() =>
                                  markTruncatedComplete(field.eid)
                                }
                              >
                                标记为完整
                              </button>
                            )}
                          <button
                            className="btn btn-sm danger"
                            onClick={() => removeField(field.eid)}
                          >
                            <Trash2 size={13} />
                            删除
                          </button>
                        </div>
                        <div
                          data-eid={field.eid}
                          contentEditable
                          suppressContentEditableWarning
                          ref={(element) => {
                            fieldRefs.current[field.eid] = element;
                          }}
                          onFocus={(event) => {
                            setFocusedEid(field.eid);
                            selectPendingText(event.currentTarget, text);
                          }}
                          onBlur={() => setFocusedEid(null)}
                          onInput={(event) => {
                            if (event.nativeEvent.isComposing) return;
                            const target = event.currentTarget;
                            handleInput(
                              group.key,
                              field.eid,
                              field.label,
                              target.innerHTML,
                              target.textContent ?? "",
                            );
                            clearEditedSpanColor(
                              target,
                              target.textContent ?? "",
                            );
                          }}
                          onCompositionEnd={(event) => {
                            const target = event.currentTarget;
                            handleInput(
                              group.key,
                              field.eid,
                              field.label,
                              target.innerHTML,
                              target.textContent ?? "",
                            );
                            clearEditedSpanColor(
                              target,
                              target.textContent ?? "",
                            );
                          }}
                          style={{
                            background: isPending ? "var(--amber-light)" : "var(--gray-50, #f9fafb)",
                            border: isPending ? "1px solid #fcd34d" : "1px solid var(--border)",
                            borderRadius: "var(--radius-sm)",
                            padding: "12px 14px",
                            fontSize: 14,
                            lineHeight: 1.6,
                            outline: "none",
                            whiteSpace: "pre-wrap",
                          }}
                        />
                      </div>
                    );
                  })
                ) : (
                  <div style={{ color: "var(--muted)", fontSize: 13 }}>
                    暂无内容，可点击右上角“添加文字框”。
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  },
);

export default GraphEditor;
