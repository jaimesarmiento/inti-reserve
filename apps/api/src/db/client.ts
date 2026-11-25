import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "postgres://inti:inti@localhost:5432/inti_reserve";

export const client = postgres(url, { max: 10 });
export const db = drizzle(client, { schema });

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Runs `fn` in a transaction with the active business set for RLS.
 * `set_config(..., true)` only lasts for the transaction, so a pooled
 * connection never inherits the business of another request.
 */
export function withTenant<T>(businessId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
    return fn(tx);
  });
}

/**
 * Transaction with the authenticated user set for RLS: it can only read the
 * user's own `staff` memberships (policy from migration 0003).
 */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

/**
 * Transaction that can read exactly one invitation: the one whose token hash
 * is set for RLS (policy `invitation_by_token`, migration 0005). To write, the
 * callback switches to the invitation's business with `setTenant`.
 */
export function withInvitationToken<T>(tokenHash: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.invite_token_hash', ${tokenHash}, true)`);
    return fn(tx);
  });
}

/** Sets the active business for RLS for the rest of the current transaction. */
export async function setTenant(tx: Tx, businessId: string) {
  await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
}

/** Postgres SQLSTATE for an exclusion constraint violation. */
export const EXCLUSION_VIOLATION = "23P01";
/** Postgres SQLSTATE for a unique violation. */
export const UNIQUE_VIOLATION = "23505";

export function pgErrorCode(err: unknown): string | undefined {
  let e: unknown = err;
  // Drizzle wraps the driver error in `cause`.
  while (e && typeof e === "object") {
    if ("code" in e && typeof e.code === "string") return e.code;
    e = "cause" in e ? e.cause : undefined;
  }
  return undefined;
}
