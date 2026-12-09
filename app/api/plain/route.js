import { allSections, investorFlows } from "@/lib/market";
import { DEFAULT_WATCHLIST } from "@/lib/catalog";
import { plainText } from "@/lib/format";

export const maxDuration = 60;

// 스크립트·AI 에이전트용 평문 시세. 인증 없음, 기본 관심종목 기준.
// 투자자별 순매수(시장·국내 종목, 최근 며칠 추이)는 FLOW_ 섹션으로 뒤에 붙는다.
export async function GET() {
  const [data, flows] = await Promise.all([
    allSections(DEFAULT_WATCHLIST, { investors: false }),
    investorFlows(DEFAULT_WATCHLIST),
  ]);
  data.flows = flows;
  return new Response(plainText(data), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=30" },
  });
}
