import { describe, it, expect } from "vitest";
import { krState, usState, usRegularOpen, usRegularClose, usSessionMarks, krActive, krTtl, KR_IDLE_TTL } from "@/lib/market";
import { plainText, fmtEok } from "@/lib/format";
import { rememberKrDays, __clearHolidays } from "@/lib/holidays";

describe("장 상태", () => {
  const at = (iso) => new Date(iso);
  it("평일 장중 + 오늘 세션이면 OPEN", () => {
    expect(krState("20261208", at("2026-12-08T10:00:00+09:00"))).toBe("OPEN");
  });
  it("장 마감 후 CLOSED", () => {
    expect(krState("20261208", at("2026-12-08T16:00:00+09:00"))).toBe("CLOSED");
  });
  it("세션이 어제면 CLOSED", () => {
    expect(krState("20261207", at("2026-12-08T10:00:00+09:00"))).toBe("CLOSED");
  });
  it("미국: 정규장 시간이고 마지막 분봉 30분 이내면 OPEN", () => {
    const now = Date.parse("2026-12-14T15:00:00Z"); // 월 ET 10:00
    expect(usState([{ t: now - 60e3, v: 1 }], now)).toBe("OPEN");
    expect(usState([{ t: now - 3 * 3600e3, v: 1 }], now)).toBe("CLOSED");
    expect(usState([], now)).toBe("NODATA");
  });
  it("미국: 주간거래·프리마켓 분봉이 방금 왔어도 정규장 전이면 CLOSED", () => {
    const now = Date.parse("2026-12-21T07:16:00Z"); // 월 KST 16:16 = ET 02:16
    expect(usState([{ t: now - 60e3, v: 1 }], now)).toBe("CLOSED");
    const pre = Date.parse("2026-12-14T14:00:00Z"); // ET 09:00 프리마켓
    expect(usState([{ t: pre - 60e3, v: 1 }], pre)).toBe("CLOSED");
  });
  it("미국: 애프터마켓·서머타임·휴장일", () => {
    const after = Date.parse("2026-12-14T21:30:00Z"); // ET 16:30
    expect(usState([{ t: after - 60e3, v: 1 }], after)).toBe("CLOSED");
    const edt = Date.parse("2026-07-15T13:45:00Z"); // EDT 09:45
    expect(usState([{ t: edt - 60e3, v: 1 }], edt)).toBe("OPEN");
    const xmas = Date.parse("2026-12-25T15:00:00Z"); // 성탄절 ET 10:00
    expect(usState([{ t: xmas - 60e3, v: 1 }], xmas)).toBe("CLOSED");
  });
});

describe("국내 키 캐시 TTL (장 시간 밖에서는 30분)", () => {
  // 2026-12-11은 금요일
  const at = (iso) => new Date(iso);
  it("평일 08:30~18:10 KST 안에서는 그대로", () => {
    expect(krActive(at("2026-12-11T08:30:00+09:00"))).toBe(true);
    expect(krActive(at("2026-12-11T15:30:00+09:00"))).toBe(true);
    expect(krActive(at("2026-12-11T18:09:59+09:00"))).toBe(true);
    expect(krTtl(60_000, at("2026-12-11T10:00:00+09:00"))).toBe(60_000);
  });
  it("장 시간 밖·주말에는 30분", () => {
    expect(krActive(at("2026-12-11T08:29:00+09:00"))).toBe(false);
    expect(krActive(at("2026-12-11T18:10:00+09:00"))).toBe(false);
    expect(krActive(at("2026-12-12T10:00:00+09:00"))).toBe(false); // 토
    expect(krTtl(60_000, at("2026-12-11T23:00:00+09:00"))).toBe(KR_IDLE_TTL);
    expect(KR_IDLE_TTL).toBe(30 * 60_000);
  });
  it("원래 TTL이 더 길면 그대로", () => {
    expect(krTtl(60 * 60_000, at("2026-12-13T10:00:00+09:00"))).toBe(60 * 60_000);
  });
});

describe("format", () => {
  it("순매수 백만원 → 억", () => {
    expect(fmtEok(123456)).toBe("+1,235억");
    expect(fmtEok(-5000)).toBe("-50억");
  });
  it("plain 텍스트", () => {
    const text = plainText({
      asOf: "2026-12-08T01:00:00Z",
      krIndexes: [{ section: "KR_INDEX", name: "KOSPI", symbol: "0001", price: 5006.03, change: 297.49, changePct: 6.32, prevClose: 4708.54, low: 4885.39, high: 5063.02, series: [], state: "OPEN", source: "kis" }],
      krStocks: [{ section: "KR_STOCK", name: "X", symbol: "000000", error: "실패|사유" }],
    });
    expect(text).toContain("AS_OF 2026-12-08T10:00 Asia/Seoul");
    expect(text).toContain("KR_INDEX|KOSPI|0001|5,006.03|+297.49|+6.32|4,708.54|4,885.39|5,063.02|-|OPEN|kis");
    expect(text).toContain("KR_STOCK|X|000000|ERROR|실패 사유");
  });
  it("plain 투자자 순매수 섹션", () => {
    const text = plainText({
      asOf: "2026-12-09T05:00:00Z",
      krIndexes: [],
      flows: {
        markets: [{ name: "KOSPI", symbol: "KSP", rows: [{ date: "20261209", basis: "intraday", foreign: -953800, institution: -339200, individual: 342900 }] }],
        stocks: [
          { name: "삼성전자", symbol: "005930", rows: [{ date: "20261209", basis: "est@14:30", foreign: -227100, institution: 2700, individual: null }, { date: "20261208", basis: "final", foreign: -30, institution: 0, individual: 30 }] },
          { name: "Y", symbol: "111111", error: "실패" },
        ],
      },
    });
    expect(text).toContain("FIELDS_FLOW section|name|symbol|date|basis|foreign|institution|individual|source");
    expect(text).toContain("FLOW_MARKET|KOSPI|KSP|2026-12-09|intraday|-9,538|-3,392|+3,429|kis");
    expect(text).toContain("FLOW_STOCK|삼성전자|005930|2026-12-09|est@14:30|-2,271|+27|-|kis");
    expect(text).toContain("FLOW_STOCK|삼성전자|005930|2026-12-08|final|0|0|0|kis");
    expect(text).toContain("FLOW_STOCK|Y|111111|ERROR|실패");
  });
});

describe("미국 정규장 시작 세로선", () => {
  const t = (iso) => Date.parse(iso);
  const pts = (...isos) => isos.map((iso) => ({ t: t(iso), v: 1 }));
  it("겨울(EST): 09:30 ET = 14:30Z", () => {
    expect(usRegularOpen(pts("2026-12-10T02:00:00Z", "2026-12-10T16:45:00Z"))).toBe(t("2026-12-10T14:30:00Z"));
  });
  it("여름(EDT): 09:30 ET = 13:30Z", () => {
    expect(usRegularOpen(pts("2026-07-15T02:00:00Z", "2026-07-15T18:00:00Z"))).toBe(t("2026-07-15T13:30:00Z"));
  });
  it("장 시작 전에 끝난 시계열이면 null", () => {
    expect(usRegularOpen(pts("2026-12-10T02:00:00Z", "2026-12-10T14:00:00Z"))).toBeNull();
  });
  it("빈 시계열이면 null", () => {
    expect(usRegularOpen([])).toBeNull();
    expect(usSessionMarks([])).toEqual([]);
  });
  it("마감(16:00 ET): 겨울 21:00Z, 여름 20:00Z", () => {
    expect(usRegularClose(pts("2026-12-10T02:00:00Z", "2026-12-11T00:00:00Z"))).toBe(t("2026-12-10T21:00:00Z"));
    expect(usRegularClose(pts("2026-07-15T02:00:00Z", "2026-07-15T23:00:00Z"))).toBe(t("2026-07-15T20:00:00Z"));
  });
  it("조기 폐장일은 마감선이 13:00 ET (#67)", () => {
    expect(usRegularClose(pts("2026-12-24T02:00:00Z", "2026-12-24T22:00:00Z"))).toBe(t("2026-12-24T18:00:00Z"));
    expect(usRegularClose(pts("2028-07-03T02:00:00Z", "2028-07-03T21:00:00Z"))).toBe(t("2028-07-03T17:00:00Z")); // 서머타임
    expect(usRegularClose(pts("2026-12-24T02:00:00Z", "2026-12-24T17:30:00Z"))).toBeNull(); // 아직 장중
    expect(usRegularClose([])).toBeNull();
  });
  it("조기 폐장 뒤에는 새 분봉이 와도 CLOSED (#67)", () => {
    const open = t("2026-12-24T17:59:00Z");
    const closed = t("2026-12-24T18:00:00Z");
    expect(usState([{ t: open - 60e3, v: 1 }], open)).toBe("OPEN");
    expect(usState([{ t: closed - 60e3, v: 1 }], closed)).toBe("CLOSED");
  });
  it("장중이면 시작선만, 애프터마켓까지 있으면 시작·마감 둘 다", () => {
    expect(usSessionMarks(pts("2026-12-10T02:00:00Z", "2026-12-10T16:45:00Z"))).toEqual([t("2026-12-10T14:30:00Z")]);
    expect(usSessionMarks(pts("2026-12-10T02:00:00Z", "2026-12-11T00:00:00Z"))).toEqual([t("2026-12-10T14:30:00Z"), t("2026-12-10T21:00:00Z")]);
  });
});

describe("국내 휴장일 (#48)", () => {
  const at = (iso) => new Date(iso);
  it("KIS가 휴장이라고 한 평일은 krActive가 아니다", () => {
    __clearHolidays();
    rememberKrDays([{ date: "20261231", open: false }]);
    expect(krActive(at("2026-12-31T10:00:00+09:00"))).toBe(false);
    expect(krTtl(60_000, at("2026-12-31T10:00:00+09:00"))).toBe(KR_IDLE_TTL);
    expect(krActive(at("2026-12-30T10:00:00+09:00"))).toBe(true);
    __clearHolidays();
  });
});
