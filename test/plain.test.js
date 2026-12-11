import { describe, it, expect, vi, beforeEach } from "vitest";
import { parsePlainSections, PLAIN_SECTIONS, LITE_SECTIONS } from "@/lib/plain";

vi.mock("@/lib/market", () => ({
  plainData: vi.fn(async (_watchlist, sections) => ({
    asOf: "2026-12-08T01:00:00Z",
    krIndexes: sections.includes("KR_INDEX")
      ? [{ section: "KR_INDEX", name: "KOSPI", symbol: "0001", price: 5006.03, change: 297.49, changePct: 6.32, prevClose: 4708.54, low: 4885.39, high: 5063.02, series: [], state: "OPEN", source: "kis" }]
      : undefined,
    flows: sections.includes("FLOW") ? { markets: [], stocks: [] } : undefined,
  })),
}));

const { plainData } = await import("@/lib/market");
const { GET } = await import("@/app/api/plain/route");
const q = (s) => new URLSearchParams(s);

describe("parsePlainSections", () => {
  it("쿼리 없으면 전체", () => {
    expect(parsePlainSections(q(""))).toEqual({ sections: PLAIN_SECTIONS });
  });
  it("lite=1 이면 지수·지표만", () => {
    expect(parsePlainSections(q("lite=1"))).toEqual({ sections: ["KR_INDEX", "US_INDEX", "MACRO"] });
    expect(parsePlainSections(q("lite"))).toEqual({ sections: LITE_SECTIONS });
    expect(parsePlainSections(q("lite=0"))).toEqual({ sections: PLAIN_SECTIONS });
  });
  it("sections 선택: 대소문자 무시, 정해진 순서, FLOW_* 는 FLOW", () => {
    expect(parsePlainSections(q("sections=macro, kr_index"))).toEqual({ sections: ["KR_INDEX", "MACRO"] });
    expect(parsePlainSections(q("sections=FLOW_MARKET"))).toEqual({ sections: ["FLOW"] });
  });
  it("sections가 lite보다 우선", () => {
    expect(parsePlainSections(q("lite=1&sections=US_STOCK"))).toEqual({ sections: ["US_STOCK"] });
  });
  it("모르는 섹션·빈 값은 오류", () => {
    expect(parsePlainSections(q("sections=KR_INDEX,FOO")).error).toMatch(/FOO/);
    expect(parsePlainSections(q("sections=")).error).toBeTruthy();
  });
});

describe("GET /api/plain", () => {
  beforeEach(() => {
    plainData.mockClear();
  });

  it("기본 동작은 전체 섹션(투자자 수급 포함)", async () => {
    const res = await GET(new Request("http://x/api/plain"));
    expect(res.status).toBe(200);
    expect(plainData.mock.calls[0][1]).toEqual(PLAIN_SECTIONS);
    const text = await res.text();
    expect(text).toContain("KR_INDEX|KOSPI|0001|5,006.03");
    expect(text).toContain("FIELDS_FLOW");
  });

  it("성공 응답은 브라우저 30초, Vercel CDN 30초 + stale-while-revalidate 60초", async () => {
    const res = await GET(new Request("http://x/api/plain?lite=1"));
    expect(res.headers.get("cache-control")).toBe("public, max-age=30");
    expect(res.headers.get("vercel-cdn-cache-control")).toBe("max-age=30, stale-while-revalidate=60");
  });

  it("lite=1 은 수급 없이 지수·지표만 조회", async () => {
    const res = await GET(new Request("http://x/api/plain?lite=1"));
    expect(plainData.mock.calls[0][1]).toEqual(LITE_SECTIONS);
    const text = await res.text();
    expect(text).toContain("KR_INDEX|KOSPI");
    expect(text).not.toContain("FLOW");
  });

  it("잘못된 sections 는 400", async () => {
    const res = await GET(new Request("http://x/api/plain?sections=NOPE"));
    expect(res.status).toBe(400);
    expect(await res.text()).toMatch(/^ERROR .*NOPE/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("vercel-cdn-cache-control")).toBeNull();
    expect(plainData).not.toHaveBeenCalled();
  });
});
