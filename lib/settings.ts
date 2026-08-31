import type { AppDb } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

export const FIXED_MODEL =
  process.env.DEFAULT_MODEL ?? "deepseek-chat";
export const FIXED_BASE_URL =
  process.env.DEFAULT_BASE_URL ?? "https://api.deepseek.com";

export interface SafeSettings {
  model: string;
  baseURL: string;
  hasKey: boolean;
  hasEmbeddingKey: boolean;
  usage: {
    used: number;
  };
}

export function safeSettings(
  db: AppDb,
  accountId: string,
): SafeSettings {
  const account = db.getAccount(accountId);
  const used = db.getUsageTotal(accountId).cost_cny;
  return {
    model: FIXED_MODEL,
    baseURL: FIXED_BASE_URL,
    hasKey: Boolean(account?.model_key_enc),
    hasEmbeddingKey: Boolean(account?.embedding_key_enc),
    usage: {
      used,
    },
  };
}

export function updateModelSettings(
  db: AppDb,
  accountId: string,
  input: {
    model?: string;
    baseURL?: string;
    apiKey?: string;
    embeddingApiKey?: string;
  },
) {
  if (input.apiKey) {
    db.updateAccountKeys(accountId, {
      modelKeyEnc: encryptSecret(input.apiKey),
    });
  }
  if (input.embeddingApiKey) {
    db.updateAccountKeys(accountId, {
      embeddingKeyEnc: encryptSecret(input.embeddingApiKey),
    });
  }
}

export function getStoredApiKey(
  db: AppDb,
  accountId = "default",
): string | null {
  const account = db.getAccount(accountId);
  const encrypted = account?.model_key_enc;
  return encrypted ? decryptSecret(encrypted) : null;
}

export function getStoredEmbeddingKey(
  db: AppDb,
  accountId = "default",
): string | null {
  const account = db.getAccount(accountId);
  const encrypted = account?.embedding_key_enc;
  return encrypted ? decryptSecret(encrypted) : null;
}

export type ConnectionStatus =
  | "available"
  | "invalid_key"
  | "quota"
  | "network";

export function classifyConnectionError(error: unknown): ConnectionStatus {
  const status = (error as { status?: number })?.status;
  const code = (error as { code?: string })?.code;
  const message = error instanceof Error ? error.message : "";
  if (status === 401 || status === 403 || code === "invalid_api_key") {
    return "invalid_key";
  }
  if (status === 429 || /insufficient_quota|rate_limit/i.test(message)) {
    return "quota";
  }
  return "network";
}
