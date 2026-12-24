import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as client from "@/lib/kis/client";
import { domesticStockIntraday, domesticIndexIntraday } from "@/lib/kis/quotes";

vi.mock("@/lib/kis/client", () => ({ kisGet: vi.fn(), KisError: class extends Error {}, setTokenStore: () => {} }));

const pad = (n) => String(n).padStart(2, "0");
/** from~to(분) 1분봉, 최신순 */
const minutes = (date, from, to, price) => {
  const out = [];
  for (let m = to; m >= from; m--) out.push({ stck_bsop_date: date, stck_cntg_hour: `${pad(Math.floor(m / 60))}${pad(m % 60)}00`, stck_prpr: String(price) });
  return out;
};
const session = (date, regular, after) => [...minutes(date, 960, 1199, after), ...minutes(date, 540, 930, regular)];

/**
 * 2026-12-24에 실제 KIS로 확인한 동작: 요청한 (일자, 시각) 이하의 봉 120개를 최신순으로 준다.
 * rolled: 새 거래일이 열리기 전의 KIS. 일자가 아직 없으면 직전 거래일의 같은 시각으로 해석한다(23일 시세가 22일로 나온 경우).
 */
function kisMinutes(bars, { rolled = false } = {}) {
  const latest = bars[0].stck_bsop_date;
  return (q) => {
    const date = rolled && q.FID_INPUT_DATE_1 > latest ? latest : q.FID_INPUT_DATE_1;
    const key = date + q.FID_INPUT_HOUR_1;
    return { output1: {}, output2: bars.filter((r) => r.stck_bsop_date + r.stck_cntg_hour <= key).slice(0, 120) };
  };
}

const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 16);
const bars = [...session("20261223", 180800, 182300), ...session("20261222", 178900, 177600)];

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(client.kisGet).mockReset();
});

describe("국내 종목 분봉의 거래일", () => {
  for (const rolled of [true, false]) {
    for (const now of ["2026-12-24T00:53:00+09:00", "2026-12-24T08:40:00+09:00"]) {
      it(`${now} (rolled=${rolled}): 23일 정규장 09:00~15:30`, async () => {
        vi.setSystemTime(new Date(now));
        const respond = kisMinutes(bars, { rolled });
        vi.mocked(client.kisGet).mockImplementation(async (_p, _t, q) => respond(q));
        const r = await domesticStockIntraday("005930");
        expect(r.session).toBe("20261223");
        expect(kst(r.series[0].t)).toBe("2026-12-23T09:00");
        expect(kst(r.series.at(-1).t)).toBe("2026-12-23T15:30");
        expect(r.series.at(-1).v).toBe(180800);
      });
    }
  }
  it("휴장일 낮에도 직전 거래일 전체", async () => {
    vi.setSystemTime(new Date("2026-12-25T10:00:00+09:00"));
    const respond = kisMinutes(bars);
    vi.mocked(client.kisGet).mockImplementation(async (_p, _t, q) => respond(q));
    expect(kst((await domesticStockIntraday("005930")).series.at(-1).t)).toBe("2026-12-23T15:30");
  });
  it("장중에는 오늘 지금까지", async () => {
    vi.setSystemTime(new Date("2026-12-24T10:00:00+09:00"));
    const respond = kisMinutes([...minutes("20261224", 540, 600, 184000), ...bars]);
    vi.mocked(client.kisGet).mockImplementation(async (_p, _t, q) => respond(q));
    const r = await domesticStockIntraday("005930");
    expect(r.session).toBe("20261224");
    expect(r.series).toHaveLength(61);
    expect(kst(r.series.at(-1).t)).toBe("2026-12-24T10:00");
  });
});

describe("국내 지수 시간별의 거래일", () => {
  const day = (date, vol) => ({ stck_bsop_date: date, bstp_nmix_prpr: "5223.44", acml_vol: vol, prdy_vrss_sign: "2", bstp_nmix_prdy_vrss: "50.03", bstp_nmix_prdy_ctrt: "0.97" });
  const run = async (now, hours, daily) => {
    vi.setSystemTime(new Date(now));
    vi.mocked(client.kisGet).mockImplementation(async (_p, tr) =>
      tr === "FHPUP02120000" ? { output2: daily } : { output: hours.map((h) => ({ bsop_hour: h, bstp_nmix_prpr: "5223.44" })) },
    );
    return (await domesticIndexIntraday("0001")).map((p) => kst(p.t));
  };
  it("자정 이후·휴장일에는 마지막 거래일", async () => {
    const daily = [day("20261224", "0"), day("20261223", "207095")];
    expect(await run("2026-12-24T00:53:00+09:00", ["153000", "090000"], daily)).toEqual(["2026-12-23T09:00", "2026-12-23T15:30"]);
    expect(await run("2026-12-25T10:00:00+09:00", ["153000"], [day("20261224", "9")])).toEqual(["2026-12-24T15:30"]);
  });
  it("장중에는 오늘, 정규장 밖 시각의 행은 버린다", async () => {
    expect(await run("2026-12-24T09:10:00+09:00", ["090500", "090000", "000000"], [day("20261224", "10")])).toEqual(["2026-12-24T09:00", "2026-12-24T09:05"]);
  });
});
