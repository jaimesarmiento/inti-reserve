import { describe, expect, it } from "vitest";
import { safeRedirect } from "./auth";

describe("safeRedirect", () => {
  it("returns to internal routes", () => {
    expect(safeRedirect("/panel/agenda?view=week")).toBe("/panel/agenda?view=week");
  });

  it.each(["https://malicious.example", "//malicious.example", "javascript:alert(1)", undefined, 42])(
    "never redirects outside the app (%s)",
    (target) => {
      expect(safeRedirect(target)).toBe("/panel");
    },
  );
});
