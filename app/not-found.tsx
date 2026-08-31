import Link from "next/link";

export default function NotFound() {
  return (
    <div className="panel" style={{ maxWidth: 560, margin: "60px auto" }}>
      <div className="panel-head">岗位不存在或已删除</div>
      <div className="panel-body">
        <p style={{ color: "var(--muted)", fontSize: 14, marginBottom: 16 }}>
          该岗位可能已被清理，或链接已失效。你可以回到岗位列表查看现有岗位。
        </p>
        <Link className="btn primary" href="/">
          返回岗位列表
        </Link>
      </div>
    </div>
  );
}
