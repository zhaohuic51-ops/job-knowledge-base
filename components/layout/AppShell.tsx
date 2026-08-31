"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Download,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/chat", label: "AI对话", icon: MessageSquare },
  { href: "/", label: "岗位列表", icon: LayoutGrid },
  { href: "/new", label: "新建岗位", icon: Plus },
  { href: "/export", label: "导出互通", icon: Download },
  { href: "/trash", label: "回收站", icon: Trash2 },
  { href: "/settings", label: "设置", icon: Settings },
];

function isActivePath(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/" || pathname.startsWith("/maps");
  }
  return pathname === href;
}

export default function AppShell({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const [accountName, setAccountName] = useState("");
  const isAuthPage =
    pathname.startsWith("/login") || pathname.startsWith("/register");

  useEffect(() => {
    void fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.account?.name) setAccountName(data.account.name);
      })
      .catch(() => {});
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  if (isAuthPage) {
    return <main className="auth-main">{children}</main>;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-dot" />
          岗位知识库
        </div>
        <div
          style={{
            fontSize: 11,
            color: "rgba(0,0,0,0.35)",
            marginTop: -12,
            marginBottom: 4,
            paddingLeft: 10,
          }}
        >
          made by ccc
        </div>
        <nav className="nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-item${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon />
                {item.label}
              </Link>
            );
          })}
        </nav>
        {accountName && (
          <div className="account-capsule">
            <span className="account-capsule-name">{accountName}</span>
            <button
              className="icon-btn"
              title="退出登录"
              aria-label="退出登录"
              onClick={() => void logout()}
            >
              <LogOut size={15} />
            </button>
          </div>
        )}
      </aside>
      <main className="main">
        <div className="page">{children}</div>
      </main>
    </div>
  );
}
