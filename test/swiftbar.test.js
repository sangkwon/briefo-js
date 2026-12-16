import { describe, expect, it } from "vitest";
import { bearerSwiftbarToken, createSwiftbarToken, hashSwiftbarToken } from "@/lib/swiftbar-token";
import marketTime from "../tools/swiftbar/market-time.cjs";

const { marketForNow } = marketTime;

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

describe("SwiftBar market schedule", () => {
  it("shows Korea on weekdays from 08:30 to before 18:10 KST", () => {
    expect(marketForNow(new Date("2026-12-16T08:30:00+09:00"))).toBe("KR");
    expect(marketForNow(new Date("2026-12-16T18:09:00+09:00"))).toBe("KR");
    expect(marketForNow(new Date("2026-12-16T18:10:00+09:00"))).toBe("US");
  });

  it("shows the US outside the Korea schedule, including weekends", () => {
    expect(marketForNow(new Date("2026-12-16T08:29:00+09:00"))).toBe("US");
    expect(marketForNow(new Date("2026-12-19T12:00:00+09:00"))).toBe("US");
  });
});
