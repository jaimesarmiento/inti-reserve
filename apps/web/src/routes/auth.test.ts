import { describe, expect, it } from "vitest";
import { safeRedirect } from "./auth";

describe("safeRedirect", () => {
  it("vuelve a rutas internas", () => {
    expect(safeRedirect("/panel/agenda?view=week")).toBe("/panel/agenda?view=week");
  });

  it.each(["https://sitio-malicioso.example", "//sitio-malicioso.example", "javascript:alert(1)", undefined, 42])(
    "no redirige fuera de la app (%s)",
    (target) => {
      expect(safeRedirect(target)).toBe("/panel");
    },
  );
});
