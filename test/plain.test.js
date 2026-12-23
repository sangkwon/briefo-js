import { describe, it, expect, vi, beforeEach } from "vitest";
import { parsePlainSections, parsePlainSymbols, PLAIN_SECTIONS, LITE_SECTIONS, MAX_PLAIN_SYMBOLS } from "@/lib/plain";
import { DEFAULT_WATCHLIST } from "@/lib/catalog";
import { createSwiftbarToken, hashSwiftbarToken } from "@/lib/swiftbar-token";

const { adminClient, resolveSymbols } = vi.hoisted(() => ({ adminClient: vi.fn(), resolveSymbols: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient }));
vi.mock("@/lib/symbols", () => ({ resolveSymbols }));

vi.mock("@/lib/market", () => ({
  plainData: vi.fn(async (_watchlist, sections) => ({
    asOf: "2026-12-08T01:00:00Z",
    krIndexes: sections.includes("KR_INDEX")
      ? [{ section: "KR_INDEX", name: "KOSPI", symbol: "0001", price: 5006.03, change: 297.49, changePct: 6.32, prevClose: 4708.54, low: 4885.39, high: 5063.02, series: [], state: "OPEN", source: "kis" }]
      : undefined,
    krStocks: sections.includes("KR_STOCK") ? [] : undefined,
    usStocks: sections.includes("US_STOCK") ? [] : undefined,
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

describe("parsePlainSymbols", () => {
  it("없으면 null", () => {
    expect(parsePlainSymbols(q(""))).toEqual({ symbols: null });
  });
  it("국내·미국을 섞어 적은 순서대로, 대소문자 무시·중복 제거", () => {
    expect(parsePlainSymbols(q("symbols=nvda, 005930,NVDA,0001a0,BRK.B"))).toEqual({
      symbols: [
        { market: "US", symbol: "NVDA" },
        { market: "KR", symbol: "005930" },
        { market: "KR", symbol: "0001A0" },
        { market: "US", symbol: "BRK.B" },
      ],
    });
  });
  it("빈 값·형식 오류·개수 초과는 오류", () => {
    expect(parsePlainSymbols(q("symbols=")).error).toBeTruthy();
    expect(parsePlainSymbols(q("symbols=NVDA,5930")).error).toMatch(/5930/);
    expect(parsePlainSymbols(q("symbols=삼성전자")).error).toBeTruthy();
    const many = (n) => q(`symbols=${Array.from({ length: n }, (_, i) => String(100000 + i)).join(",")}`);
    expect(parsePlainSymbols(many(MAX_PLAIN_SYMBOLS)).symbols).toHaveLength(MAX_PLAIN_SYMBOLS);
    expect(parsePlainSymbols(many(MAX_PLAIN_SYMBOLS + 1)).error).toMatch(/최대/);
  });
});

describe("GET /api/plain", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("토큰·symbols 없이는 기본 관심종목, DB·종목 색인을 건드리지 않는다", async () => {
    await GET(new Request("http://x/api/plain"));
    expect(plainData.mock.calls[0][0]).toBe(DEFAULT_WATCHLIST);
    expect(adminClient).not.toHaveBeenCalled();
    expect(resolveSymbols).not.toHaveBeenCalled();
  });

  describe("토큰 (#51)", () => {
    const mine = [{ market: "US", symbol: "TSLA", name: "테슬라", exchange: "NAS" }];
    const eqs = [];
    const db = (tokenRow) => {
      eqs.length = 0;
      const query = (result) => {
        const b = { select: () => b, order: () => b, eq: (...a) => (eqs.push(a), b), maybeSingle: async () => result, then: (ok, no) => Promise.resolve(result).then(ok, no) };
        return b;
      };
      adminClient.mockReturnValue({
        from: (table) => query({ data: table === "swiftbar_tokens" ? tokenRow : mine, error: null }),
      });
    };
    const call = (authorization, qs = "") => GET(new Request(`http://x/api/plain${qs}`, { headers: { authorization } }));

    it("유효하면 그 계정의 관심종목을 캐시 없이 준다", async () => {
      db({ user_id: "user-1" });
      const token = createSwiftbarToken();
      const res = await call(`Bearer ${token}`, "?sections=US_STOCK");
      expect(res.status).toBe(200);
      expect(plainData).toHaveBeenCalledWith(mine, ["US_STOCK"]);
      expect(eqs).toEqual([["token_hash", hashSwiftbarToken(token)], ["user_id", "user-1"]]);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("vercel-cdn-cache-control")).toBeNull();
    });

    it("모르는 토큰·형식이 틀린 헤더는 401 (기본 종목으로 넘어가지 않음)", async () => {
      db(null);
      for (const authorization of [`Bearer ${createSwiftbarToken()}`, "Bearer nope"]) {
        const res = await call(authorization);
        expect(res.status).toBe(401);
        expect(await res.text()).toMatch(/^ERROR /);
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect(res.headers.get("vercel-cdn-cache-control")).toBeNull();
      }
      expect(plainData).not.toHaveBeenCalled();
    });

    it("symbols를 같이 보내면 symbols가 우선하고 응답은 여전히 비공개", async () => {
      db({ user_id: "user-1" });
      const picked = [{ market: "KR", symbol: "005930", name: "삼성전자" }];
      resolveSymbols.mockResolvedValue({ watchlist: picked, unknown: [] });
      const res = await call(`Bearer ${createSwiftbarToken()}`, "?symbols=005930");
      expect(plainData.mock.calls[0][0]).toEqual(picked);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    });
  });

  describe("symbols (#51)", () => {
    it("토큰 없이 지정한 종목을 공개 캐시로 주고, 없는 종목은 ERROR 줄로 알린다", async () => {
      const picked = [{ market: "KR", symbol: "005930", name: "삼성전자" }];
      resolveSymbols.mockResolvedValue({ watchlist: picked, unknown: [{ market: "US", symbol: "ZZZZZ" }] });
      const res = await GET(new Request("http://x/api/plain?symbols=005930,ZZZZZ"));
      expect(res.status).toBe(200);
      expect(plainData.mock.calls[0][0]).toEqual(picked);
      expect(await res.text()).toContain("US_STOCK|ZZZZZ|ZZZZZ|ERROR|");
      expect(res.headers.get("cache-control")).toBe("public, max-age=30");
      expect(adminClient).not.toHaveBeenCalled();
    });

    it("형식 오류는 조회 없이 400", async () => {
      const res = await GET(new Request("http://x/api/plain?symbols=12"));
      expect(res.status).toBe(400);
      expect(resolveSymbols).not.toHaveBeenCalled();
      expect(plainData).not.toHaveBeenCalled();
    });
  });
});
