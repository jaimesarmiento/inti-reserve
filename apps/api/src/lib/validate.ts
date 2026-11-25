import { zValidator } from "@hono/zod-validator";
import type { z } from "zod";

/** zValidator with readable errors: `{ error, fields: { "customer.phone": "…" } }` and status 400. */
export const validate = <T extends "json" | "query", S extends z.ZodType>(target: T, schema: S) =>
  zValidator(target, schema, (result, c) => {
    if (result.success) return;
    const fields = Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
    return c.json({ error: result.error.issues[0]?.message ?? "Datos inválidos", fields }, 400);
  });
