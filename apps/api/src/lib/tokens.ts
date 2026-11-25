import { createHash, randomBytes } from "node:crypto";

/** URL-safe random token with 256 bits of entropy (43 base64url characters). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 of a token. Only the hash is stored, so leaked rows do not expose usable links. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Cheap shape check before touching the database. */
export const isTokenShaped = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
