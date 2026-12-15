function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateApiKey(): { rawKey: string; prefix: string } {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const rawKey = `hp_live_${toHex(bytes)}`;
  return { rawKey, prefix: rawKey.slice(0, 14) };
}

export async function hashApiKey(rawKey: string): Promise<string> {
  const data = new TextEncoder().encode(rawKey);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(digest));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

export async function verifyApiKey(
  db: D1Database,
  providedKey: string | undefined
): Promise<{ valid: boolean; keyId?: string; mode: "authenticated" | "open_demo" | "invalid" }> {
  const keyRows = await db
    .prepare("SELECT id, key_hash FROM api_keys")
    .all<{ id: string; key_hash: string }>();

  // If no API keys have been provisioned yet, allow open ingestion for local/demo onboarding
  if (!keyRows.results || keyRows.results.length === 0) {
    return { valid: true, mode: "open_demo" };
  }

  if (!providedKey) {
    return { valid: false, mode: "invalid" };
  }

  const candidateHash = await hashApiKey(providedKey.trim());
  for (const row of keyRows.results) {
    if (timingSafeEqualHex(candidateHash, row.key_hash)) {
      await db
        .prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?")
        .bind(row.id)
        .run();
      return { valid: true, keyId: row.id, mode: "authenticated" };
    }
  }

  return { valid: false, mode: "invalid" };
}
