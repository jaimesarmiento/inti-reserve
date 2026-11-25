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
 * Ejecuta `fn` en una transacción con el negocio activo fijado para RLS.
 * `set_config(..., true)` dura solo lo que dura la transacción, así que una
 * conexión reutilizada del pool nunca hereda el negocio de otra petición.
 */
export function withTenant<T>(businessId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
    return fn(tx);
  });
}

/**
 * Transacción con el usuario autenticado fijado para RLS: solo permite leer
 * sus propias membresías en `staff` (política de la migración 0003).
 */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

/** Código SQLSTATE de Postgres para violación de exclusion constraint. */
export const EXCLUSION_VIOLATION = "23P01";
/** Código SQLSTATE de Postgres para violación de unicidad. */
export const UNIQUE_VIOLATION = "23505";

export function pgErrorCode(err: unknown): string | undefined {
  let e: unknown = err;
  // Drizzle envuelve el error del driver en `cause`.
  while (e && typeof e === "object") {
    if ("code" in e && typeof e.code === "string") return e.code;
    e = "cause" in e ? e.cause : undefined;
  }
  return undefined;
}
