import { describe, it, expect } from "vitest";
import { krState, usState } from "@/lib/market";
import { plainText, fmtEok } from "@/lib/format";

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
  it("미국: 마지막 분봉 90분 이내면 OPEN", () => {
    const now = Date.now();
    expect(usState([{ t: now - 60e3, v: 1 }], now)).toBe("OPEN");
    expect(usState([{ t: now - 3 * 3600e3, v: 1 }], now)).toBe("CLOSED");
    expect(usState([], now)).toBe("NODATA");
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
});
