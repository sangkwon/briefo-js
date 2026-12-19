import { describe, it, expect, vi, beforeEach } from "vitest";
import { usHolidays, usMarketHoliday, krOpenDay, rememberKrDays, loadKrCalendar, kstYmd, __clearHolidays } from "@/lib/holidays";
import { __clearCache } from "@/lib/cache";
import { parseHolidays } from "@/lib/kis/parse";

beforeEach(() => {
  __clearHolidays();
  __clearCache();
});

describe("미국 NYSE 휴장일", () => {
  it("2026년 (독립기념일 토 → 7/3 금)", () => {
    expect([...usHolidays(2026)].sort()).toEqual([
      "20260101", "20260119", "20260216", "20260403", "20260525",
      "20260619", "20260703", "20260907", "20261126", "20261225",
    ]);
  });

  it("2027년 (준틴스·성탄 토 → 금, 독립기념일 일 → 월)", () => {
    expect([...usHolidays(2027)].sort()).toEqual([
      "20270101", "20270118", "20270215", "20270326", "20270531",
      "20270618", "20270705", "20270906", "20271125", "20271224",
    ]);
  });

  it("새해가 토요일이면 전년 12/31을 쉬지 않는다", () => {
    expect(usMarketHoliday("20211231")).toBe(false);
    expect(usMarketHoliday("20220101")).toBe(false);
    expect(usMarketHoliday("20230102")).toBe(true); // 새해 일 → 월
  });

  it("평일은 휴장일이 아니다", () => {
    expect(usMarketHoliday("20261218")).toBe(false);
  });
});

describe("국내 휴장일 (KIS)", () => {
  const at = (iso) => new Date(iso);

  it("모르면 평일 여부로 판단", () => {
    expect(krOpenDay("20261225", false)).toBe(true);
    expect(krOpenDay("20261226", true)).toBe(false);
  });

  it("KIS 결과를 기억해 휴장일을 안다", async () => {
    const load = vi.fn(async () => [
      { date: "20261224", open: true },
      { date: "20261225", open: false },
    ]);
    await loadKrCalendar(at("2026-12-24T09:00:00+09:00"), load);
    expect(load).toHaveBeenCalledWith("20261224");
    expect(krOpenDay("20261225", false)).toBe(false);
    expect(krOpenDay("20261224", false)).toBe(true);
    // 이미 아는 날이면 다시 부르지 않는다
    await loadKrCalendar(at("2026-12-25T09:00:00+09:00"), load);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("조회가 실패하면 던지지 않고 평일 기준, 10분 동안 다시 부르지 않는다", async () => {
    const load = vi.fn(async () => {
      throw new Error("boom");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(loadKrCalendar(at("2026-12-31T09:00:00+09:00"), load)).resolves.toBeUndefined();
    await loadKrCalendar(at("2026-12-31T09:01:00+09:00"), load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(krOpenDay("20261231", false)).toBe(true);
    warn.mockRestore();
  });

  it("기억은 최근 400일까지만", () => {
    const days = Array.from({ length: 410 }, (_, i) => ({ date: String(20250101 + i), open: true }));
    rememberKrDays(days);
    expect(krOpenDay("20250101", true)).toBe(false); // 지워져 주말 기준
    expect(krOpenDay(String(20250101 + 409), true)).toBe(true);
  });

  it("kstYmd", () => {
    expect(kstYmd(at("2026-12-24T15:30:00Z"))).toBe("20261225");
  });

  it("parseHolidays: opnd_yn으로 개장 여부", () => {
    expect(
      parseHolidays([
        { bass_dt: "20261224", wday_dvsn_cd: "05", bzdy_yn: "Y", tr_day_yn: "Y", opnd_yn: "Y", sttl_day_yn: "Y" },
        { bass_dt: "20261225", wday_dvsn_cd: "06", bzdy_yn: "N", tr_day_yn: "N", opnd_yn: "N", sttl_day_yn: "N" },
        { bass_dt: "" },
      ]),
    ).toEqual([
      { date: "20261224", open: true },
      { date: "20261225", open: false },
    ]);
    expect(parseHolidays(undefined)).toEqual([]);
    expect(parseHolidays({ bass_dt: "20261231", opnd_yn: "N" })).toEqual([{ date: "20261231", open: false }]);
  });
});
