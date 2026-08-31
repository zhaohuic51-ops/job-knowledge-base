"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "注册失败");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-panel">
      <div className="auth-title">岗位知识库</div>
      <div className="auth-subtitle">创建一个账号，岗位数据只属于这个账号</div>
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="账号名称"
      />
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="密码（至少6位）"
      />
      {error && <div className="auth-error">{error}</div>}
      <button className="btn primary" disabled={loading} onClick={() => void submit()}>
        {loading ? "创建中…" : "创建账号"}
      </button>
      <div className="auth-link">
        已有账号？<Link href="/login">去登录</Link>
      </div>
    </div>
  );
}
