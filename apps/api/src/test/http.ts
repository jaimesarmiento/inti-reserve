import { webOrigins } from "../lib/origins";
import { addDays, localDateOf, weekdayOf, zonedToUtc } from "@inti-reserve/shared";
import { app } from "../app";

/** Origen permitido: Better Auth rechaza POST con cookies desde otros orígenes (CSRF). */
const ORIGIN = webOrigins[0]!;
export const TZ = "America/Lima";

/** Identificador único por ejecución, para no chocar con datos de otras corridas. */
export const RUN = Math.random().toString(36).slice(2, 8);

export interface Client {
  cookie: string;
  request: (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Response>;
  json: <T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => Promise<{ status: number; body: T }>;
}

function makeClient(cookie: string): Client {
  const request = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method,
      headers: {
        origin: ORIGIN,
        ...(cookie ? { cookie } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  return {
    cookie,
    request,
    json: async <T>(method: string, path: string, body?: unknown, headers?: Record<string, string>) => {
      const res = await request(method, path, body, headers);
      return { status: res.status, body: (res.status === 204 ? undefined : await res.json()) as T };
    },
  };
}

export const anonymous = () => makeClient("");

/** Registra un usuario con correo y contraseña y devuelve un cliente con su cookie de sesión. */
export async function signUp(label: string): Promise<Client & { email: string }> {
  const email = `${label}-${RUN}@inti-reserve.test`;
  const res = await anonymous().request("POST", "/api/auth/sign-up/email", {
    name: label,
    email,
    password: "clave-de-prueba-123",
  });
  if (res.status !== 200) throw new Error(`sign-up ${res.status}: ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { ...makeClient(cookie), email };
}

/** Próxima fecha local (desde mañana) que cae en el día de la semana indicado. */
export function nextWeekday(weekday: number, from = Date.now()): string {
  let date = addDays(localDateOf(from, TZ), 1);
  while (weekdayOf(date) !== weekday) date = addDays(date, 1);
  return date;
}

export const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Date(zonedToUtc(date, h * 60 + m, TZ)).toISOString();
};

export const closedWeek = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
