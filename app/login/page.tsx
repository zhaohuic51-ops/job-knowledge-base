"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "登录失败");
        return;
      }
      router.push(searchParams.get("next") || "/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-panel">
      <div className="auth-title">岗位知识库</div>
      <div className="auth-subtitle">登录你的账号</div>
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="账号名称"
      />
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="密码"
      />
      {error && <div className="auth-error">{error}</div>}
      <button className="btn primary" disabled={loading} onClick={() => void submit()}>
        {loading ? "登录中…" : "登录"}
      </button>
      <div className="auth-link">
        还没有账号？<Link href="/register">创建一个</Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="auth-panel">
          <div className="auth-title">岗位知识库</div>
          <div className="auth-subtitle">加载中…</div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
