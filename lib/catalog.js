// 모든 사용자에게 공통인 시장 섹션과, 새 사용자의 기본 관심종목

export const KR_INDEXES = [
  { id: "KOSPI", name: "KOSPI", code: "0001", market: "KSP", naver: "KOSPI", yahoo: "^KS11" },
  { id: "KOSDAQ", name: "KOSDAQ", code: "1001", market: "KSQ", naver: "KOSDAQ", yahoo: "^KQ11" },
];

// naver: 네이버페이 증권 해외지수 코드(api.stock.naver.com/index/{코드}/basic로 확인)
// kis: [시장구분(N 지수, X 환율, I 국채, S 금선물), 코드]. 실패하거나 없으면 yahoo로 대체.
export const US_INDEXES = [
  { id: "SPX", name: "S&P 500", kis: ["N", "SPX"], naver: ".INX", yahoo: "^GSPC" },
  { id: "NDX", name: "나스닥 100", kis: ["N", "NDX"], naver: ".NDX", yahoo: "^NDX" },
  // KIS의 .DJI 일봉은 하루 늦게 갱신되어(2026-12-09 확인) 야후를 쓴다
  { id: "DJI", name: "다우존스", naver: ".DJI", yahoo: "^DJI" },
  { id: "SOX", name: "필라델피아 반도체", kis: ["N", "SOX"], naver: ".SOX", yahoo: "^SOX" },
];

// naver: 네이버페이 증권 marketindex 경로 (api.stock.naver.com/marketindex/{경로}로 확인)
export const MACROS = [
  { id: "USDKRW", name: "원/달러 환율", unit: "KRW", digits: 2, kis: ["X", "FX@KRW"], naver: "exchange/FX_USDKRW", yahoo: "KRW=X" },
  { id: "GOLD", name: "금 (뉴욕 선물)", unit: "USD/oz", digits: 2, naver: "metals/GCcv1", yahoo: "GC=F" },
  { id: "BRENT", name: "브렌트유", unit: "USD/bbl", digits: 2, naver: "energy/LCOcv1", yahoo: "BZ=F" },
  { id: "US10Y", name: "미국채 10년물 금리", unit: "%", digits: 3, naver: "bond/US10YT=RR", yahoo: "^TNX" },
];

// 새 사용자의 기본 관심종목 (DB 트리거도 같은 목록으로 채운다: supabase/migrations)
export const DEFAULT_WATCHLIST = [
  { market: "KR", symbol: "005930", name: "삼성전자" },
  { market: "KR", symbol: "000660", name: "SK하이닉스" },
  { market: "KR", symbol: "009150", name: "삼성전기" },
  { market: "KR", symbol: "035420", name: "NAVER" },
  { market: "KR", symbol: "005380", name: "현대차" },
  { market: "US", symbol: "NVDA", name: "엔비디아", exchange: "NAS" },
  { market: "US", symbol: "MU", name: "마이크론", exchange: "NAS" },
  { market: "US", symbol: "GOOG", name: "알파벳 (GOOG)", exchange: "NAS" },
  { market: "US", symbol: "AIPO", name: "AIPO (AI·전력 인프라 ETF)", exchange: "NAS" },
];

// ---- 네이버페이 증권(m.stock.naver.com) 링크 ----------------------------------

const NAVER = "https://m.stock.naver.com";

/** 국내 종목 */
export const naverUrl = (code) => `${NAVER}/domestic/stock/${code}/total`;
/** 국내 지수 (KOSPI, KOSDAQ) */
export const naverKrIndexUrl = (code) => `${NAVER}/domestic/index/${code}/total`;
/** 해외 지수 (.INX, .NDX, .DJI, .SOX) */
export const naverWorldIndexUrl = (code) => `${NAVER}/worldstock/index/${code}/total`;
/** 매크로 (예: exchange/FX_USDKRW) */
export const naverMarketIndexUrl = (path) => `${NAVER}/marketindex/${path}`;

/**
 * 미국 티커 → 네이버(로이터) 코드. 나스닥은 ".O"를 붙이고 뉴욕·아멕스는 붙이지 않는다
 * (NVDA.O, KO, SPY — 2026-12-11 api.stock.naver.com 확인). 클래스주 BRK.B → BRKb.
 * 거래소를 모르면 나스닥으로 본다.
 */
export function naverUsCode(symbol, exchange = "NAS") {
  const s = String(symbol).toUpperCase();
  const dot = s.indexOf(".");
  const base = dot > 0 ? s.slice(0, dot) + s.slice(dot + 1).toLowerCase() : s;
  return exchange === "NAS" ? `${base}.O` : base;
}
/** 미국 종목 */
export const naverUsStockUrl = (symbol, exchange) => `${NAVER}/worldstock/stock/${naverUsCode(symbol, exchange)}/total`;

export const KR_CODE = /^[0-9A-Z]{6}$/;
export const US_SYMBOL = /^[A-Z][A-Z0-9.\-]{0,9}$/;
