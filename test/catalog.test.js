import { describe, it, expect } from "vitest";
import {
  KR_INDEXES,
  US_INDEXES,
  MACROS,
  naverUrl,
  naverKrIndexUrl,
  naverWorldIndexUrl,
  naverMarketIndexUrl,
  naverUsCode,
  naverUsStockUrl,
} from "@/lib/catalog";
import { dailyLink } from "@/lib/market";

const N = "https://m.stock.naver.com";

describe("네이버페이 증권 링크", () => {
  it("국내 종목·지수", () => {
    expect(naverUrl("005930")).toBe(`${N}/domestic/stock/005930/total`);
    expect(naverKrIndexUrl("KOSPI")).toBe(`${N}/domestic/index/KOSPI/total`);
    expect(KR_INDEXES.map((i) => naverKrIndexUrl(i.naver))).toEqual([
      `${N}/domestic/index/KOSPI/total`,
      `${N}/domestic/index/KOSDAQ/total`,
    ]);
  });

  it("해외 지수", () => {
    expect(naverWorldIndexUrl(".INX")).toBe(`${N}/worldstock/index/.INX/total`);
    expect(US_INDEXES.map((i) => dailyLink(i, "US_INDEX"))).toEqual([
      `${N}/worldstock/index/.INX/total`,
      `${N}/worldstock/index/.NDX/total`,
      `${N}/worldstock/index/.DJI/total`,
      `${N}/worldstock/index/.SOX/total`,
    ]);
  });

  it("매크로", () => {
    expect(naverMarketIndexUrl("exchange/FX_USDKRW")).toBe(`${N}/marketindex/exchange/FX_USDKRW`);
    expect(MACROS.map((i) => dailyLink(i, "MACRO"))).toEqual([
      `${N}/marketindex/exchange/FX_USDKRW`,
      `${N}/marketindex/metals/GCcv1`,
      `${N}/marketindex/energy/LCOcv1`,
      `${N}/marketindex/bond/US10YT=RR`,
    ]);
  });

  it("미국 종목 코드: 나스닥만 .O, 뉴욕·아멕스는 접미사 없음", () => {
    expect(naverUsCode("NVDA", "NAS")).toBe("NVDA.O");
    expect(naverUsCode("AIPO", "NAS")).toBe("AIPO.O");
    expect(naverUsCode("KO", "NYS")).toBe("KO");
    expect(naverUsCode("SPY", "AMS")).toBe("SPY");
    expect(naverUsCode("MU")).toBe("MU.O");
    expect(naverUsCode("BRK.B", "NYS")).toBe("BRKb");
    expect(naverUsStockUrl("NVDA", "NAS")).toBe(`${N}/worldstock/stock/NVDA.O/total`);
  });
});
