import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import {
  clearEmbeddingUnavailable,
  getEmbeddingConfig,
  isEmbeddingConfigured,
  markEmbeddingUnavailable,
  rebuildAccountEmbeddings,
} from "@/lib/embeddings";
import { requireAccount } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const db = getDb();
  const config = getEmbeddingConfig(db, auth.account.id);
  if (!isEmbeddingConfigured(config)) {
    return Response.json(
      { error: "未配置向量检索密钥，请先在设置页填写" },
      { status: 400 },
    );
  }
  try {
    const result = await rebuildAccountEmbeddings({
      db,
      accountId: auth.account.id,
      config,
    });
    clearEmbeddingUnavailable(db);
    return Response.json(result);
  } catch (error) {
    markEmbeddingUnavailable(db, 10);
    console.error("rebuild embeddings failed:", error);
    return Response.json(
      { error: "向量索引重建失败，请检查密钥或稍后重试" },
      { status: 502 },
    );
  }
}
