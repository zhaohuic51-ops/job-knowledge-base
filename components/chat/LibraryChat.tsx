"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MoreHorizontal, Send } from "lucide-react";
import { getUnsavedSnapshots } from "@/lib/unsaved";
import {
  appendChatHistoryDelta,
  getChatHistory,
  getChatHistorySnapshot,
  resetChatHistoryLast,
  setChatHistory,
  subscribeChatHistory,
} from "@/lib/chat-history";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const EMPTY_HISTORY: ChatMessage[] = [];
const REMOVED_MARKER = "已从上下文中剔除该回答";

export default function LibraryChat() {
  const messages = useSyncExternalStore(
    subscribeChatHistory,
    getChatHistorySnapshot,
    () => EMPTY_HISTORY,
  );
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [menuIndex, setMenuIndex] = useState<number | null>(null);
  const [indexing, setIndexing] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading]);

  async function send() {
    const question = input.trim();
    if (!question || loading) return;
    setInput("");
    setError("");
    setIndexing(true);
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: question },
      { role: "assistant", content: "" },
    ];
    setChatHistory(nextMessages);
    setLoading(true);
    try {
      const res = await fetch("/api/library-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history: messages.filter(
            (item) => item.content !== REMOVED_MARKER,
          ),
          snapshots: getUnsavedSnapshots(),
        }),
      });
      if (!res.ok || !res.body) {
        let message = "请求失败，请稍后重试";
        try {
          const data = (await res.json()) as { error?: string; message?: string };
          message = data.error ?? data.message ?? message;
        } catch {
          // keep default message
        }
        throw new Error(message);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      let hasError = false;
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          const line = block
            .split("\n")
            .find((item) => item.startsWith("data: "));
          if (!line) continue;
          let event: { type?: string; content?: string; message?: string };
          try {
            event = JSON.parse(line.slice(6)) as {
              type?: string;
              content?: string;
              message?: string;
            };
          } catch {
            continue;
          }
          if (event.type === "delta" && typeof event.content === "string") {
            appendChatHistoryDelta(event.content);
          }
          if (event.type === "reset") {
            resetChatHistoryLast();
          }
          if (event.type === "done" && typeof event.content === "string") {
            answer = event.content;
          }
          if (event.type === "error" && typeof event.message === "string") {
            setError(event.message);
            hasError = true;
          }
        }
      }
      setIndexing(false);
      if (hasError) {
        setChatHistory(getChatHistory().slice(0, -1));
      } else {
        const current = getChatHistory();
        setChatHistory(
          current.map((msg, index) =>
            index === current.length - 1 ? { ...msg, content: answer } : msg,
          ),
        );
      }
    } catch (error) {
      setError(
        error instanceof Error && error.message
          ? error.message
          : "网络异常，请稍后重试",
      );
      setIndexing(false);
      setChatHistory(getChatHistory().slice(0, -1));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="panel"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "calc(100vh - 170px)",
        minHeight: 480,
      }}
    >
      <div
        className="panel-body"
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
          gap: 10,
        }}
      >
        <div
          ref={messagesRef}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            paddingRight: 4,
          }}
        >
          {indexing && (
            <div
              style={{
                fontSize: 11,
                color: "var(--muted)",
                textAlign: "center",
                padding: "2px 0",
              }}
            >
              正在检索岗位索引…
            </div>
          )}
          {messages.length === 0 && (
            <div
              style={{
                margin: "auto",
                fontSize: 24,
                fontWeight: 600,
                color: "#111827",
                textAlign: "center",
              }}
            >
              Hello，你好
            </div>
          )}
          {messages.map((msg, index) => (
            <div key={index} style={{ position: "relative" }}>
              <div
                style={{
                  alignSelf: msg.role === "user" ? "flex-end" : "flex-start",
                  maxWidth: "74%",
                  width: "fit-content",
                  background:
                    msg.content === REMOVED_MARKER
                      ? "transparent"
                      : msg.role === "user"
                        ? "var(--primary-light)"
                        : "var(--gray-50, #f9fafb)",
                  border:
                    msg.content === REMOVED_MARKER
                      ? "none"
                      : "1px solid var(--border)",
                  borderRadius: 8,
                  padding:
                    msg.content === REMOVED_MARKER ? "2px 12px" : "8px 12px",
                  fontSize: msg.content === REMOVED_MARKER ? 11 : 13,
                  color:
                    msg.content === REMOVED_MARKER
                      ? "rgba(0,0,0,0.35)"
                      : undefined,
                  lineHeight: 1.6,
                  whiteSpace: "pre-wrap",
                  marginLeft: msg.role === "user" ? "auto" : 0,
                }}
              >
              {msg.content === REMOVED_MARKER
                ? REMOVED_MARKER
                : msg.content ||
                  (loading && index === messages.length - 1 ? "思考中…" : "")}
              </div>
              {msg.role === "assistant" &&
                msg.content &&
                msg.content !== REMOVED_MARKER && (
                <button
                  className="btn"
                  aria-label="回答操作"
                  style={{
                    position: "absolute",
                    top: -2,
                    right: 0,
                    padding: "1px 4px",
                    minWidth: 0,
                  }}
                  onClick={() =>
                    setMenuIndex(menuIndex === index ? null : index)
                  }
                >
                  <MoreHorizontal size={13} />
                </button>
                )}
              {menuIndex === index &&
                msg.role === "assistant" &&
                msg.content !== REMOVED_MARKER && (
                <div
                  style={{
                    position: "absolute",
                    top: 18,
                    right: 0,
                    zIndex: 5,
                    background: "#fff",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
                    minWidth: 128,
                    padding: 2,
                  }}
                >
                  <button
                    className="btn"
                    style={{
                      width: "100%",
                      justifyContent: "flex-start",
                      fontSize: 12,
                      padding: "6px 8px",
                    }}
                    onClick={() => {
                      const history = getChatHistory();
                      const removed = history.filter(
                        (_, itemIndex) =>
                          itemIndex !== index &&
                          !(
                            itemIndex === index - 1 &&
                            history[index - 1]?.role === "user"
                          ),
                      );
                      const insertAt = Math.max(0, index - 1);
                      setChatHistory(
                        [
                          ...removed.slice(0, insertAt),
                          {
                            role: "assistant",
                            content: REMOVED_MARKER,
                          },
                          ...removed.slice(insertAt),
                        ],
                      );
                      setMenuIndex(null);
                    }}
                  >
                    不满意该回答
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        {error && (
          <div style={{ fontSize: 13, color: "var(--red)", marginBottom: 8 }}>
            {error}
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="随心输入"
            style={{
              flex: 1,
              minHeight: 64,
              padding: 10,
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              fontSize: 13,
              resize: "vertical",
            }}
          />
          <button
            className="btn primary"
            disabled={loading || !input.trim()}
            onClick={() => void send()}
          >
            <Send size={14} />
            发送
          </button>
        </div>
      </div>
    </div>
  );
}
