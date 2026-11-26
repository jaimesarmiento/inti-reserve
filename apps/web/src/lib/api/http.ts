import { selectedBusinessId } from "../business";
import { ApiError, ConflictError, NotFoundError, UnauthorizedError } from "./types";

/**
 * fetch to the API. In development Vite proxies `/api` to the backend, so the
 * browser sees a single origin and the session cookie travels on its own.
 */
export async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        // Which business to act on when the account belongs to several.
        ...(selectedBusinessId() ? { "x-business-id": selectedBusinessId()! } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.");
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    fields?: Record<string, string>;
    code?: string;
  };
  if (res.ok) return data as T;

  const message = data.error ?? "Algo salió mal. Inténtalo de nuevo.";
  if (res.status === 401) throw new UnauthorizedError(message);
  if (res.status === 404) throw new NotFoundError(message);
  if (res.status === 409) throw new ConflictError(message, data.fields, data.code);
  throw new ApiError(message, res.status, data.fields, data.code);
}

/** `{ a: 1, b: undefined }` → `?a=1` */
export function qs(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined) as [string, string | number][];
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : "";
}
