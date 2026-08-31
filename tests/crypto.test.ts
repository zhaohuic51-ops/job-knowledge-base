import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

describe("crypto", () => {
  it("round-trips encrypted secrets", () => {
    const encrypted = encryptSecret("sk-test-123", "secret-key");
    expect(encrypted).not.toContain("sk-test-123");
    expect(decryptSecret(encrypted, "secret-key")).toBe("sk-test-123");
  });

  it("returns null for wrong secret", () => {
    const encrypted = encryptSecret("sk-test-123", "secret-key");
    expect(decryptSecret(encrypted, "wrong-key")).toBeNull();
  });
});
