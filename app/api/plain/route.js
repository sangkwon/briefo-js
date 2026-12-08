import { allSections } from "@/lib/market";
import { DEFAULT_WATCHLIST } from "@/lib/catalog";
import { plainText } from "@/lib/format";

export const maxDuration = 60;

// 스크립트·AI 에이전트용 평문 시세. 인증 없음, 기본 관심종목 기준, 순매수 제외.
export async function GET() {
  const data = await allSections(DEFAULT_WATCHLIST, { investors: false });
  return new Response(plainText(data), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=30" },
  });
}
