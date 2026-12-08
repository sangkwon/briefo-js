import { describe, it, expect } from "vitest";
import {
  signed,
  kstTime,
  parseDomesticStock,
  parseDomesticIndex,
  parseOverseasStock,
  parseOverseasIndex,
  parseDomesticMinuteBars,
  parseOverseasMinuteBars,
  parseDailyBars,
} from "@/lib/kis/parse";

describe("signed", () => {
  it("하락 부호(5)면 음수로 만든다 (값에 부호가 없어도)", () => {
    expect(signed("1200", "5")).toBe(-1200);
    expect(signed("-1200", "5")).toBe(-1200);
    expect(signed("3.5", "2")).toBe(3.5);
    expect(signed("0", "3")).toBe(0);
  });
  it("빈 값은 null", () => expect(signed("", "2")).toBeNull());
});

describe("kstTime", () => {
  it("KST 날짜·시각을 epoch로", () => {
    expect(new Date(kstTime("20261208", "090000")).toISOString()).toBe("2026-12-08T00:00:00.000Z");
  });
});

describe("국내 종목 현재가", () => {
  it("전일 종가를 현재가 - 대비로 계산", () => {
    const q = parseDomesticStock({
      stck_prpr: "189400",
      prdy_vrss: "11900",
      prdy_vrss_sign: "2",
      prdy_ctrt: "6.70",
      stck_oprc: "180000",
      stck_hgpr: "193200",
      stck_lwpr: "179000",
      acml_vol: "1234567",
    });
    expect(q).toMatchObject({ price: 189400, change: 11900, changePct: 6.7, prevClose: 177500, high: 193200, low: 179000 });
  });
  it("하락", () => {
    const q = parseDomesticStock({ stck_prpr: "100", prdy_vrss: "-5", prdy_vrss_sign: "5", prdy_ctrt: "-4.76" });
    expect(q).toMatchObject({ change: -5, changePct: -4.76, prevClose: 105 });
  });
});

describe("국내 지수", () => {
  it("파싱", () => {
    const q = parseDomesticIndex({
      bstp_nmix_prpr: "5006.03",
      bstp_nmix_prdy_vrss: "297.49",
      prdy_vrss_sign: "2",
      bstp_nmix_prdy_ctrt: "6.32",
    });
    expect(q.price).toBe(5006.03);
    expect(q.prevClose).toBe(4708.54);
  });
});

describe("해외", () => {
  it("종목: base가 전일 종가", () => {
    const q = parseOverseasStock({ last: "165.05", diff: "39.52", sign: "2", rate: "+31.48", base: "125.53", tvol: "100" });
    expect(q).toMatchObject({ price: 165.05, change: 39.52, changePct: 31.48, prevClose: 125.53 });
  });
  it("지수: 하락 부호", () => {
    const q = parseOverseasIndex({ ovrs_nmix_prpr: "6000", ovrs_nmix_prdy_vrss: "30", prdy_vrss_sign: "5", prdy_ctrt: "-0.5", ovrs_nmix_prdy_clpr: "6030" });
    expect(q).toMatchObject({ price: 6000, change: -30, changePct: -0.5, prevClose: 6030 });
  });
});

describe("분봉/일봉", () => {
  it("국내 분봉: 같은 세션만, 오름차순", () => {
    const rows = [
      { stck_bsop_date: "20261208", stck_cntg_hour: "090200", stck_prpr: "102" },
      { stck_bsop_date: "20261208", stck_cntg_hour: "090100", stck_prpr: "101" },
      { stck_bsop_date: "20261205", stck_cntg_hour: "153000", stck_prpr: "99" },
    ];
    const s = parseDomesticMinuteBars(rows, "20261208");
    expect(s.map((p) => p.v)).toEqual([101, 102]);
  });
  it("해외 분봉: 마지막 세션만", () => {
    const rows = [
      { tymd: "20261207", kymd: "20261208", khms: "055500", last: "10.5" },
      { tymd: "20261207", kymd: "20261208", khms: "055000", last: "10.4" },
      { tymd: "20261204", kymd: "20261205", khms: "055500", last: "9" },
    ];
    expect(parseOverseasMinuteBars(rows).map((p) => p.v)).toEqual([10.4, 10.5]);
  });
  it("일봉 오름차순", () => {
    const s = parseDailyBars([
      { stck_bsop_date: "20261205", ovrs_nmix_prpr: "2" },
      { stck_bsop_date: "20261204", ovrs_nmix_prpr: "1" },
    ]);
    expect(s.map((p) => p.v)).toEqual([1, 2]);
  });
});
