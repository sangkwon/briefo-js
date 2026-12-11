import { describe, it, expect } from "vitest";
import { refreshDelayMs, onVisible, OPEN_REFRESH_MS, IDLE_REFRESH_MS } from "@/lib/refresh";

describe("refreshDelayMs", () => {
  it("OPEN 카드가 하나라도 있으면 1분", () => {
    const data = { krIndexes: [{ state: "CLOSED" }], usStocks: [{ state: "OPEN" }] };
    expect(refreshDelayMs(data)).toBe(OPEN_REFRESH_MS);
    expect(OPEN_REFRESH_MS).toBe(60_000);
  });
  it("모두 CLOSED·NODATA·오류 카드면 10분", () => {
    const data = { krIndexes: [{ state: "CLOSED" }], krStocks: [{ error: "x" }], usIndexes: [{ state: "NODATA" }], macros: [] };
    expect(refreshDelayMs(data)).toBe(IDLE_REFRESH_MS);
    expect(IDLE_REFRESH_MS).toBe(600_000);
  });
  it("데이터가 없거나 이상해도 10분", () => {
    expect(refreshDelayMs(null)).toBe(IDLE_REFRESH_MS);
    expect(refreshDelayMs({ krIndexes: "x", usStocks: [null] })).toBe(IDLE_REFRESH_MS);
  });
  it("카드 섹션이 아닌 값의 state는 보지 않는다", () => {
    expect(refreshDelayMs({ flows: [{ state: "OPEN" }] })).toBe(IDLE_REFRESH_MS);
  });
});

describe("onVisible", () => {
  const now = 1_000_000_000;
  it("갱신한 적 없으면 바로", () => {
    expect(onVisible(0, OPEN_REFRESH_MS, now)).toEqual({ now: true, waitMs: 0 });
  });
  it("마지막 갱신 후 60초 이상이면 바로", () => {
    expect(onVisible(now - 60_000, IDLE_REFRESH_MS, now)).toEqual({ now: true, waitMs: 0 });
  });
  it("60초 미만이면 주기의 남은 시간 뒤", () => {
    expect(onVisible(now - 20_000, OPEN_REFRESH_MS, now)).toEqual({ now: false, waitMs: 40_000 });
    expect(onVisible(now - 59_000, IDLE_REFRESH_MS, now)).toEqual({ now: false, waitMs: 541_000 });
  });
});
