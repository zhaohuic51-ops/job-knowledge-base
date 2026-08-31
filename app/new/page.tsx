"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  buildDisplayMessages,
  EXTRACT_MARKER,
  PROGRESS_GROUPS,
  type ChatMessage,
} from "@/lib/prompts";
import { parseJobGraphText } from "@/lib/schema";

interface AskEvent {
  type: "ask";
  key: string;
  keys?: string[];
  question: string;
  messages: ChatMessage[];
  displayMessages: ChatMessage[];
}

interface DoneEvent {
  type: "done";
  conversationId: string;
  content: string;
}

function getProgress(messages: ChatMessage[]) {
  const extraction = messages.find(
    (message) =>
      message.role === "assistant" &&
      message.content.includes(EXTRACT_MARKER),
  );
  const total = PROGRESS_GROUPS.reduce(
    (sum, group) => sum + group.keys.length,
    0,
  );
  if (!extraction) {
    return {
      groups: PROGRESS_GROUPS.map((group) => ({
        label: group.label,
        filled: 0,
        pending: group.keys.length,
        total: group.keys.length,
      })),
      filled: 0,
      pending: total,
      total,
    };
  }
  const raw = extraction.content.slice(EXTRACT_MARKER.length).trim();
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    const groups = PROGRESS_GROUPS.map((group) => {
      const values = group.keys.map((key) => {
        const value = parsed[key];
        return typeof value === "string" ? value : "";
      });
      const filled = values.filter(
        (value) => value && value !== "待确认",
      ).length;
      return {
        label: group.label,
        filled,
        pending: group.keys.length - filled,
        total: group.keys.length,
      };
    });
    const filled = groups.reduce((sum, group) => sum + group.filled, 0);
    return { groups, filled, pending: total - filled, total };
  } catch {
    return {
      groups: PROGRESS_GROUPS.map((group) => ({
        label: group.label,
        filled: 0,
        pending: group.keys.length,
        total: group.keys.length,
      })),
      filled: 0,
      pending: total,
      total,
    };
  }
}

export default function NewMapPage() {
  const router = useRouter();
  const [jobName, setJobName] = useState("");
  const [materials, setMaterials] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [displayMessages, setDisplayMessages] = useState<ChatMessage[]>([]);
  const [answer, setAnswer] = useState("");
  const [answerKey, setAnswerKey] = useState<string | null>(null);
  const [answerKeys, setAnswerKeys] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function callChat(payload: Record<string, unknown>) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(
          typeof data.message === "string"
            ? data.message
            : data.error === "generate_failed"
              ? "生成失败，请稍后重试"
              : "请求失败",
        );
        return;
      }
      const text = await res.text();
      const events = text
        .split("\n\n")
        .filter(Boolean)
        .map((block) => block.replace(/^data: /, ""))
        .map((line) => JSON.parse(line) as AskEvent | DoneEvent);
      for (const event of events) {
        if (event.type === "ask") {
          setAnswerKey(event.key);
          setAnswerKeys(event.keys ?? null);
          setMessages(event.messages);
          setDisplayMessages(event.displayMessages ?? buildDisplayMessages(event.messages));
        } else if (event.type === "done") {
          const graph = parseJobGraphText(event.content);
          if (!graph) {
            setError("生成结果格式不正确，请重试或补充信息后重新生成");
            return;
          }
          const created = await fetch("/api/maps", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobName, graph }),
          });
          if (created.ok) {
            const map = (await created.json()) as { id: string };
            router.push(`/maps/${map.id}`);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }

  const progress = getProgress(messages);
  const showProgress = messages.length > 0;

  return (
    <>
      <div className="page-title">新建岗位</div>
      <div className="page-desc">输入岗位名与已有材料，AI 智能追问补齐缺失信息</div>
      <div className="panel">
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <input
            value={jobName}
            onChange={(e) => setJobName(e.target.value)}
            placeholder="请输入岗位名称，如：产品运营"
            style={{ padding: 10, border: "1px solid var(--border-strong)", borderRadius: 8, fontSize: 14 }}
          />
          <textarea
            value={materials}
            onChange={(e) => setMaterials(e.target.value)}
            placeholder="粘贴 JD 文本、需求会议转录（可多段）"
            rows={5}
            style={{ padding: 10, border: "1px solid var(--border-strong)", borderRadius: 8, fontSize: 14, resize: "vertical" }}
          />
          <button
            className="btn primary"
            disabled={loading || !jobName}
            onClick={() => void callChat({ jobName, materials: materials.split(/\n{2,}/).filter(Boolean) })}
          >
            {loading ? "处理中…" : "开始生成"}
          </button>
          {showProgress && (
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "10px 12px",
                background: "var(--gray-50, #f9fafb)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12,
                  color: "var(--muted)",
                  marginBottom: 6,
                }}
              >
                <span>信息收集进度</span>
                <span>
                  已收集 {progress.filled}/{progress.total}
                </span>
              </div>
              <div
                style={{
                  height: 6,
                  background: "#e5e7eb",
                  borderRadius: 4,
                  overflow: "hidden",
                  marginBottom: 10,
                }}
              >
                <div
                  style={{
                    width: `${progress.total ? (progress.filled / progress.total) * 100 : 0}%`,
                    height: "100%",
                    background: "var(--primary)",
                    borderRadius: 4,
                  }}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {progress.groups.map((group) => (
                  <div
                    key={group.label}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      color: "var(--muted)",
                    }}
                  >
                    <span>{group.label}</span>
                    <span>
                      {group.filled}/{group.total}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {displayMessages.map((message, index) => (
            <div
              key={index}
              style={{
                background: message.role === "assistant" ? "var(--gray-100, #f3f4f6)" : "var(--primary-light)",
                padding: 10,
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              {message.content}
            </div>
          ))}
          {answerKey && (
            <>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder={
                    answerKeys && answerKeys.length > 1
                      ? "可一次回答多个，或点击右侧跳过"
                      : "回答这个问题，或点击右侧跳过"
                  }
                  style={{ flex: 1, padding: 10, border: "1px solid var(--border-strong)", borderRadius: 8, fontSize: 14 }}
                />
                <button
                  className="btn"
                  disabled={loading}
                  onClick={() => {
                    void callChat({
                      jobName,
                      materials: materials.split(/\n{2,}/).filter(Boolean),
                      answer: "跳过",
                      answerKey,
                      answerKeys,
                      messages,
                    });
                    setAnswer("");
                  }}
                >
                  跳过
                </button>
                <button
                  className="btn primary"
                  disabled={loading}
                  onClick={() => {
                    void callChat({
                      jobName,
                      materials: materials.split(/\n{2,}/).filter(Boolean),
                      answer,
                      answerKey,
                      answerKeys,
                      messages,
                    });
                    setAnswer("");
                  }}
                >
                  发送
                </button>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  className="btn"
                  disabled={loading}
                  onClick={() =>
                    void callChat({
                      jobName,
                      materials: materials.split(/\n{2,}/).filter(Boolean),
                      messages,
                      finalize: true,
                    })
                  }
                >
                  先生成草稿
                </button>
              </div>
            </>
          )}
          {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}
        </div>
      </div>
    </>
  );
}
