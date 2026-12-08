import { describe, it, expect, vi, afterEach } from "vitest";
import { yahooDaily, dedupeByDate } from "@/lib/yahoo";

afterEach(() => vi.restoreAllMocks());

describe("yahoo", () => {
  it("같은 날짜 일봉은 마지막 것만 남김", () => {
    const d = (s) => Date.parse(s);
    const pts = [
      { t: d("2026-12-07T00:00:00Z"), v: 1 },
      { t: d("2026-12-08T00:00:00Z"), v: 2 },
      { t: d("2026-12-08T09:00:00Z"), v: 3 },
    ];
    expect(dedupeByDate(pts).map((p) => p.v)).toEqual([1, 3]);
  });

  it("중복 봉이 있어도 전일 종가는 직전 거래일", async () => {
    const day = 86400;
    const t0 = Date.parse("2026-12-06T00:00:00Z") / 1000;
    const body = {
      chart: {
        result: [
          {
            meta: { regularMarketPrice: 1319.03, regularMarketTime: t0 + 2 * day + 32400, gmtoffset: 0 },
            timestamp: [t0, t0 + day, t0 + 2 * day, t0 + 2 * day + 32400],
            indicators: { quote: [{ close: [1300, 1310, 1318, 1319.03] }] },
          },
        ],
      },
    };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body)));
    const { quote } = await yahooDaily("KRW=X");
    expect(quote.prevClose).toBe(1310);
    expect(quote.change).toBeCloseTo(9.03);
  });
});

describe("yahoo 24시간 상품", () => {
  it("일봉이 자정(UTC)에 찍히고 현재 시각이 20시간 뒤여도 같은 날이면 직전 봉이 전일 종가", async () => {
    const day = 86400;
    const t0 = Date.parse("2026-12-07T00:00:00Z") / 1000;
    const body = {
      chart: {
        result: [
          {
            meta: { regularMarketPrice: 1319.16, regularMarketTime: t0 + day + 20 * 3600 + 300, gmtoffset: 0 },
            timestamp: [t0, t0 + day],
            indicators: { quote: [{ close: [1312.5, 1319.16] }] },
          },
        ],
      },
    };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body)));
    const { quote } = await yahooDaily("KRW=X");
    expect(quote.prevClose).toBe(1312.5);
  });
});
