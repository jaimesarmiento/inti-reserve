import { zValidator } from "@hono/zod-validator";
import type { z } from "zod";

/** zValidator con errores legibles: `{ error, fields: { "customer.phone": "…" } }` y estado 400. */
export const validate = <T extends "json" | "query", S extends z.ZodType>(target: T, schema: S) =>
  zValidator(target, schema, (result, c) => {
    if (result.success) return;
    const fields = Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
    return c.json({ error: result.error.issues[0]?.message ?? "Datos inválidos", fields }, 400);
  });
