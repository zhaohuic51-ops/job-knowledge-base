"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import LibraryChat from "@/components/chat/LibraryChat";
import { setChatHistory } from "@/lib/chat-history";

export default function ChatPage() {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div>
          <div className="page-title">AI对话</div>
          <div className="page-desc" style={{ marginBottom: 0 }}>
            基于已建岗位最新信息回答 · 历史最多保存50条信息
          </div>
        </div>
        <button
          className="btn"
          style={{ alignSelf: "flex-end" }}
          onClick={() => setConfirmClear(true)}
        >
          <Trash2 size={14} />
          清空对话
        </button>
      </div>
      <LibraryChat />
      {confirmClear && (
        <div
          className="modal-backdrop"
          onClick={() => setConfirmClear(false)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-title">清空对话</div>
            <div className="modal-text">确定清空当前对话记录？</div>
            <div className="modal-actions">
              <button
                className="btn"
                onClick={() => setConfirmClear(false)}
              >
                取消
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  setChatHistory([]);
                  setConfirmClear(false);
                }}
              >
                确认清空
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
