import { describe, expect, it } from "vitest";
import { tokenFromHash } from "./password";

describe("tokenFromHash", () => {
  it("reads the token from the link's fragment", () => {
    expect(tokenFromHash("#token=abc-123_XYZ")).toBe("abc-123_XYZ");
    expect(tokenFromHash("token=a%2Bb")).toBe("a+b");
  });

  it.each(["", "#", "#token=", "#other=1"])("has no token for %j", (hash) => {
    expect(tokenFromHash(hash)).toBeUndefined();
  });
});
