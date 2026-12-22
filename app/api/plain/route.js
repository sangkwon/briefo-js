import { plainData } from "@/lib/market";
import { DEFAULT_WATCHLIST } from "@/lib/catalog";
import { plainText } from "@/lib/format";
import { parsePlainSections } from "@/lib/plain";
import { PUBLIC_CACHE_HEADERS } from "@/lib/public-cache";

export const maxDuration = 60;

const TEXT = { "content-type": "text/plain; charset=utf-8" };

// 스크립트·AI 에이전트용 평문 시세. 인증 없음, 기본 관심종목 기준.
// 투자자별 순매수(시장·국내 종목, 최근 며칠 추이)는 FLOW_ 섹션으로 뒤에 붙는다.
// ?lite=1 이면 지수·지표(KR_INDEX, US_INDEX, MACRO)만, ?sections=KR_INDEX,MACRO 처럼 골라 받을 수도 있다. 오류(400)는 캐시하지 않는다.
export async function GET(request) {
  const { sections, error } = parsePlainSections(new URL(request.url).searchParams);
  if (error) {
    return new Response(`ERROR ${error}\n`, { status: 400, headers: { ...TEXT, "cache-control": "no-store" } });
  }
  const data = await plainData(DEFAULT_WATCHLIST, sections);
  return new Response(plainText(data), {
    headers: { ...TEXT, ...PUBLIC_CACHE_HEADERS },
  });
}
