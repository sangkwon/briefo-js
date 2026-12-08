// 모든 사용자에게 공통인 시장 섹션과, 새 사용자의 기본 관심종목

export const KR_INDEXES = [
  { id: "KOSPI", name: "KOSPI", code: "0001", market: "KSP", yahoo: "^KS11" },
  { id: "KOSDAQ", name: "KOSDAQ", code: "1001", market: "KSQ", yahoo: "^KQ11" },
];

// kis: [시장구분(N 지수, X 환율, I 국채, S 금선물), 코드]. 실패하거나 없으면 yahoo로 대체.
export const US_INDEXES = [
  { id: "SPX", name: "S&P 500", kis: ["N", "SPX"], yahoo: "^GSPC" },
  { id: "NDX", name: "나스닥 100", kis: ["N", "NDX"], yahoo: "^NDX" },
  // KIS의 .DJI 일봉은 하루 늦게 갱신되어(2026-12-09 확인) 야후를 쓴다
  { id: "DJI", name: "다우존스", yahoo: "^DJI" },
  { id: "SOX", name: "필라델피아 반도체", kis: ["N", "SOX"], yahoo: "^SOX" },
];

export const MACROS = [
  { id: "USDKRW", name: "원/달러 환율", unit: "KRW", digits: 2, kis: ["X", "FX@KRW"], yahoo: "KRW=X" },
  { id: "GOLD", name: "금 (뉴욕 선물)", unit: "USD/oz", digits: 2, yahoo: "GC=F" },
  { id: "BRENT", name: "브렌트유", unit: "USD/bbl", digits: 2, yahoo: "BZ=F" },
  { id: "US10Y", name: "미국채 10년물 금리", unit: "%", digits: 3, yahoo: "^TNX" },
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

export const yahooUrl = (symbol) => `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`;
export const naverUrl = (code) => `https://finance.naver.com/item/main.naver?code=${code}`;

export const KR_CODE = /^[0-9A-Z]{6}$/;
export const US_SYMBOL = /^[A-Z][A-Z0-9.\-]{0,9}$/;
