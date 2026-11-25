import { afterEach, describe, expect, it, vi } from "vitest";
import { http, qs } from "./http";
import { ApiError, ConflictError, NotFoundError, UnauthorizedError } from "./types";

const reply = (status: number, body?: unknown) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

afterEach(() => vi.restoreAllMocks());

describe("http", () => {
  it("sends the session cookie and a JSON body", async () => {
    const spy = reply(201, { booking: { id: "b1" } });
    await expect(http("POST", "/panel/bookings", { a: 1 })).resolves.toEqual({ booking: { id: "b1" } });
    expect(spy).toHaveBeenCalledWith(
      "/api/panel/bookings",
      expect.objectContaining({ method: "POST", credentials: "include", body: '{"a":1}' }),
    );
  });

  it.each([
    [401, UnauthorizedError],
    [404, NotFoundError],
    [409, ConflictError],
  ])("maps a %i to %o with the API message", async (status, ErrorClass) => {
    reply(status, { error: "Mensaje de la API", fields: { slug: "Esa dirección ya está en uso" } });
    const err = await http("GET", "/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ErrorClass);
    expect(err).toMatchObject({ message: "Mensaje de la API", status });
  });

  it("keeps per-field errors on a 409", async () => {
    reply(409, { error: "En uso", fields: { slug: "Esa dirección ya está en uso" } });
    await expect(http("POST", "/account/onboarding", {})).rejects.toMatchObject({
      fields: { slug: "Esa dirección ya está en uso" },
    });
  });

  it("explains a lost connection instead of showing a technical error", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const err = await http("GET", "/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toMatch(/conexión/);
  });

  it("does not read the body of a 204", async () => {
    reply(204);
    await expect(http("DELETE", "/panel/time-off/1")).resolves.toBeUndefined();
  });
});

describe("qs", () => {
  it("omits parameters without a value", () => {
    expect(qs({ from: "2026-11-01", to: "2026-11-07", staffId: undefined })).toBe("?from=2026-11-01&to=2026-11-07");
    expect(qs({ a: undefined })).toBe("");
  });
});
