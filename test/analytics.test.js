import { describe, expect, it } from "vitest";
import { stripQuery } from "@/lib/analytics";

describe("stripQuery", () => {
  it("쿼리스트링과 해시를 지운다", () => {
    const e = stripQuery({ type: "pageview", url: "https://briefo-js.vercel.app/auth/callback?code=secret#x" });
    expect(e).toEqual({ type: "pageview", url: "https://briefo-js.vercel.app/auth/callback" });
  });

  it("URL이 아니면 그대로 둔다", () => {
    expect(stripQuery({ type: "pageview", url: "not a url" })).toEqual({ type: "pageview", url: "not a url" });
  });
});
