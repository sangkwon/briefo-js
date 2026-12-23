import { plainData } from "@/lib/market";
import { DEFAULT_WATCHLIST } from "@/lib/catalog";
import { plainText } from "@/lib/format";
import { parsePlainSections, parsePlainSymbols } from "@/lib/plain";
import { PUBLIC_CACHE_HEADERS } from "@/lib/public-cache";
import { resolveSymbols } from "@/lib/symbols";
import { tokenWatchlist } from "@/lib/token-watchlist";

export const maxDuration = 60;

const TEXT = { "content-type": "text/plain; charset=utf-8" };
const PRIVATE = { "cache-control": "private, no-store" };

const fail = (status, error) => new Response(`ERROR ${error}\n`, { status, headers: { ...TEXT, "cache-control": "no-store" } });

// 스크립트·AI 에이전트용 평문 시세. 어떤 종목을 보여줄지는 다음 순서로 정한다 (#51).
//   1. ?symbols=005930,NVDA: 주소에 적은 종목 (인증 없음)
//   2. Authorization: Bearer brf_… (메뉴바 토큰): 그 계정의 관심종목
//   3. 둘 다 없으면 기본 관심종목
// 투자자별 순매수(시장·국내 종목, 최근 며칠 추이)는 FLOW_ 섹션으로 뒤에 붙는다.
// ?lite=1 이면 지수·지표(KR_INDEX, US_INDEX, MACRO)만, ?sections=KR_INDEX,MACRO 처럼 골라 받을 수도 있다.
//
// 캐시: Authorization 헤더가 있는 요청은 항상 private, no-store. Vercel CDN도 그런 요청에는 캐시를 쓰지 않아(x-vercel-cache: BYPASS)
// 같은 URL의 공개 캐시와 섞이지 않는다. 오류도 캐시하지 않는다.
export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const { sections, error: sectionsError } = parsePlainSections(params);
  if (sectionsError) return fail(400, sectionsError);
  const { symbols, error: symbolsError } = parsePlainSymbols(params);
  if (symbolsError) return fail(400, symbolsError);

  // 토큰을 보냈는데 틀리면 기본 관심종목으로 넘어가지 않고 401로 알린다
  const authorized = request.headers.has("authorization");
  let watchlist = DEFAULT_WATCHLIST;
  if (authorized) {
    const owner = await tokenWatchlist(request.headers);
    if (owner.error) return fail(owner.status, owner.error);
    watchlist = owner.watchlist;
  }

  let unknown = [];
  if (symbols) ({ watchlist, unknown } = await resolveSymbols(symbols));

  const data = await plainData(watchlist, sections);
  // 없는 종목은 KIS를 부르지 않고, 나머지 종목은 그대로 주면서 ERROR 줄로 알린다
  for (const { market, symbol } of unknown) {
    const cards = market === "KR" ? data.krStocks : data.usStocks;
    cards?.push({ section: `${market}_STOCK`, name: symbol, symbol, error: "종목을 찾을 수 없습니다" });
  }
  return new Response(plainText(data), {
    headers: { ...TEXT, ...(authorized ? PRIVATE : PUBLIC_CACHE_HEADERS) },
  });
}
