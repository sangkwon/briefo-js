import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as quotes from "@/lib/kis/quotes";
import { krStockCard, showRegularClose } from "@/lib/market";
import { regularSessionSummary, kstTime } from "@/lib/kis/parse";
import { rememberKrDays, __clearHolidays } from "@/lib/holidays";
import { __clearCache } from "@/lib/cache";

vi.mock("@/lib/kis/token-store", () => ({}));
vi.mock("@/lib/kis/quotes", () => ({
  domesticHolidays: vi.fn(async () => []),
  domesticStockQuote: vi.fn(),
  domesticStockIntraday: vi.fn(),
  domesticStockLastSession: vi.fn(),
}));

// 2026-12-23 삼성전자 실측: 정규장 종가 180,800(+1.06%), KRX 애프터마켓 마지막 체결 182,300(+1.90%)
const evening = { price: 182300, change: 3400, changePct: 1.9, prevClose: 178900, open: 180600, high: 185700, low: 179100, volume: 16117509 };
const intraday = (session, lastBar = "153000", close = 180800) => ({
  session,
  series: [{ t: kstTime(session, lastBar), v: close }],
  regular: { close, high: 185700, low: 179100, lastBar },
});
const card = async (now, quote, bars) => {
  vi.setSystemTime(new Date(now));
  vi.mocked(quotes.domesticStockQuote).mockResolvedValue(quote);
  vi.mocked(quotes.domesticStockIntraday).mockResolvedValue(bars);
  return krStockCard({ symbol: "005930", name: "삼성전자" }, { investors: false });
};

beforeEach(() => {
  vi.useFakeTimers();
  __clearCache();
  __clearHolidays();
  rememberKrDays([{ date: "20261223", open: true }, { date: "20261224", open: true }, { date: "20261225", open: false }]);
});
afterEach(() => vi.useRealTimers());

describe("정규장이 끝난 뒤 종목 가격", () => {
  for (const now of ["2026-12-23T17:53:00+09:00", "2026-12-23T19:59:00+09:00", "2026-12-24T00:53:00+09:00"]) {
    it(`${now}: 정규장 종가 180,800(+1.06%)`, async () => {
      const c = await card(now, evening, intraday("20261223"));
      expect(c).toMatchObject({ price: 180800, change: 1900, changePct: 1.06, prevClose: 178900, state: "CLOSED", sessionDate: "20261223" });
    });
  }
  it("휴장일 낮에도 직전 거래일 종가, 닫힘", async () => {
    const c = await card("2026-12-25T10:00:00+09:00", evening, intraday("20261224"));
    expect(c).toMatchObject({ price: 180800, state: "CLOSED" });
  });
  it("장중에는 현재가 그대로", async () => {
    const live = { ...evening, price: 184100, change: 3300, changePct: 1.83, prevClose: 180800 };
    expect(await card("2026-12-24T10:00:00+09:00", live, intraday("20261224", "100000", 184000))).toMatchObject({ price: 184100, change: 3300, state: "OPEN" });
  });
  it("개장 직후 분봉 캐시가 어제 것이어도 현재가", async () => {
    const live = { ...evening, price: 184100 };
    expect((await card("2026-12-24T09:00:30+09:00", live, intraday("20261223"))).price).toBe(184100);
  });
  it("분봉 조회가 실패하면 현재가", async () => {
    expect((await card("2026-12-23T17:53:00+09:00", evening, { series: [] })).price).toBe(182300);
  });
});

describe("showRegularClose 경계", () => {
  const at = (hm) => new Date(`2026-12-23T${hm}:00+09:00`);
  it("15:30까지는 현재가, 15:31부터 종가", () => {
    expect(showRegularClose("20261223", "153000", at("15:30"))).toBe(false);
    expect(showRegularClose("20261223", "153000", at("15:31"))).toBe(true);
  });
  it("15:30 봉이 없으면 16:00부터", () => {
    expect(showRegularClose("20261223", "151900", at("15:32"))).toBe(false);
    expect(showRegularClose("20261223", "151900", at("16:00"))).toBe(true);
  });
});

describe("regularSessionSummary", () => {
  const bar = (h, p, hi = p, lo = p) => ({ stck_bsop_date: "20261223", stck_cntg_hour: h, stck_prpr: String(p), stck_hgpr: String(hi), stck_lwpr: String(lo) });
  it("애프터마켓 봉과 다른 날은 빼고 종가·고저를 구한다", () => {
    const rows = [bar("195900", 182300, 190000, 100), bar("153000", 180800), bar("100000", 184000, 185700, 179100), { ...bar("153000", 1), stck_bsop_date: "20261222" }];
    expect(regularSessionSummary(rows, "20261223")).toEqual({ close: 180800, high: 185700, low: 179100, lastBar: "153000" });
    expect(regularSessionSummary([], "20261223")).toBeNull();
  });
});
