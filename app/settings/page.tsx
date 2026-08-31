"use client";

import { useEffect, useState } from "react";

export default function SettingsPage() {
  const [model, setModel] = useState("deepseek-chat");
  const [baseURL, setBaseURL] = useState("https://api.deepseek.com");
  const [apiKey, setApiKey] = useState("");
  const [embeddingApiKey, setEmbeddingApiKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [hasEmbeddingKey, setHasEmbeddingKey] = useState(false);
  const [usage, setUsage] = useState({ used: 0 });
  const [status, setStatus] = useState("");

  useEffect(() => {
    void fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        setModel(data.settings.model);
        setBaseURL(data.settings.baseURL);
        setHasKey(data.settings.hasKey);
        setHasEmbeddingKey(data.settings.hasEmbeddingKey);
        setUsage(data.settings.usage);
      });
  }, []);

  async function save() {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey,
        embeddingApiKey: embeddingApiKey || undefined,
      }),
    });
    const data = await res.json();
    setHasKey(data.settings.hasKey);
    setHasEmbeddingKey(data.settings.hasEmbeddingKey);
    setApiKey("");
    setEmbeddingApiKey("");
    setStatus("已保存");
  }

  async function test() {
    setStatus("测试中…");
    const res = await fetch("/api/settings/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: apiKey || undefined, baseURL, model }),
    });
    const data = await res.json();
    const statusMap: Record<string, string> = {
      available: "可用",
      invalid_key: "密钥无效",
      quota: "额度不足",
      network: "网络异常",
    };
    setStatus(`连通性：${statusMap[data.status] ?? data.status}`);
  }

  return (
    <>
      <div className="page-title">设置</div>
      <div className="page-desc">默认模型、连通性测试与用量统计</div>
      <div className="panel">
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.6 }}>
            对话模型固定 deepseek-chat，向量模型固定豆包；请填写本账号自己的密钥。
          </div>
          <label style={{ fontSize: 13 }}>
            模型密钥 {hasKey ? "（已配置，可留空不修改）" : ""}
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? "••••••••" : "填写模型密钥（可留空）"}
              style={{ display: "block", width: "100%", marginTop: 6, padding: 10, border: "1px solid var(--border-strong)", borderRadius: 8 }}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            Embedding 密钥 {hasEmbeddingKey ? "（已配置，可留空不修改）" : ""}
            <input
              type="password"
              value={embeddingApiKey}
              onChange={(e) => setEmbeddingApiKey(e.target.value)}
              placeholder={hasEmbeddingKey ? "••••••••" : "填写豆包/火山方舟密钥（可留空）"}
              style={{ display: "block", width: "100%", marginTop: 6, padding: 10, border: "1px solid var(--border-strong)", borderRadius: 8 }}
            />
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn primary" onClick={() => void save()}>
              保存设置
            </button>
            <button className="btn" onClick={() => void test()}>
              测试连通性
            </button>
          </div>
          {status && <div style={{ fontSize: 13, color: "var(--muted)" }}>{status}</div>}
          <div style={{ display: "flex", gap: 24, fontSize: 13, color: "var(--muted)" }}>
            <span>本账号已用 ¥{usage.used.toFixed(2)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
