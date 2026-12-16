import { describe, expect, it } from "vitest";
import { bearerSwiftbarToken, createSwiftbarToken, hashSwiftbarToken } from "@/lib/swiftbar-token";

describe("SwiftBar token", () => {
  it("generates a random bearer token and stores only a SHA-256 hash", () => {
    const token = createSwiftbarToken();
    const hash = hashSwiftbarToken(token);

    expect(token).toMatch(/^brf_[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(token);
    expect(hashSwiftbarToken(token)).toBe(hash);
    expect(bearerSwiftbarToken(new Headers({ authorization: `Bearer ${token}` }))).toBe(token);
  });

  it("rejects malformed or missing bearer tokens", () => {
    expect(bearerSwiftbarToken(new Headers())).toBeNull();
    expect(bearerSwiftbarToken(new Headers({ authorization: "Bearer brf_short" }))).toBeNull();
  });
});
