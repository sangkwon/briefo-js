import { plainData } from "@/lib/market";
import { DEFAULT_WATCHLIST } from "@/lib/catalog";
import { plainText } from "@/lib/format";
import { parsePlainSections } from "@/lib/plain";

export const maxDuration = 60;

// 캐시 헤더 (#16)
// - 브라우저·스크립트: 30초 (Cache-Control)
// - Vercel CDN: 30초 신선 + 60초 동안은 오래된 응답을 주면서 뒤에서 갱신 (Vercel-CDN-Cache-Control)
//   Vercel-CDN-Cache-Control은 Vercel CDN만 읽고 브라우저로는 보내지 않는다. Cache-Control에 s-maxage를 쓰면
//   Vercel이 그 값을 소비해 브라우저에는 max-age=0 이 가므로, 두 헤더로 나눠 브라우저 30초 캐시를 유지한다.
//   CDN 캐시 키는 쿼리스트링을 포함한 URL이라 ?lite=1, ?sections=... 는 각각 따로 캐시된다.
// - 오류(400)는 캐시하지 않는다.
export const CACHE_HEADERS = {
  "cache-control": "public, max-age=30",
  "vercel-cdn-cache-control": "max-age=30, stale-while-revalidate=60",
};
const TEXT = { "content-type": "text/plain; charset=utf-8" };

// 스크립트·AI 에이전트용 평문 시세. 인증 없음, 기본 관심종목 기준.
// 투자자별 순매수(시장·국내 종목, 최근 며칠 추이)는 FLOW_ 섹션으로 뒤에 붙는다.
// ?lite=1 이면 지수·지표(KR_INDEX, US_INDEX, MACRO)만, ?sections=KR_INDEX,MACRO 처럼 골라 받을 수도 있다.
export async function GET(request) {
  const { sections, error } = parsePlainSections(new URL(request.url).searchParams);
  if (error) {
    return new Response(`ERROR ${error}\n`, { status: 400, headers: { ...TEXT, "cache-control": "no-store" } });
  }
  const data = await plainData(DEFAULT_WATCHLIST, sections);
  return new Response(plainText(data), {
    headers: { ...TEXT, ...CACHE_HEADERS },
  });
}
