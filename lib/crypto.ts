import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";

export function getSecret(): string {
  return process.env.APP_KEY_SECRET ?? "dev-secret-change-me";
}

export function encryptSecret(plain: string, secret = getSecret()): string {
  const key = createHash("sha256").update(secret, "utf-8").digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf-8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(
  payload: string,
  secret = getSecret(),
): string | null {
  try {
    const [ivPart, tagPart, dataPart] = payload.split(":");
    if (!ivPart || !tagPart || !dataPart) return null;
    const key = createHash("sha256").update(secret, "utf-8").digest();
    const iv = Buffer.from(ivPart, "base64");
    const tag = Buffer.from(tagPart, "base64");
    const encrypted = Buffer.from(dataPart, "base64");
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf-8");
  } catch {
    return null;
  }
}
