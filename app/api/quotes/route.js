import { getUser } from "@/lib/supabase/server";
import { listWatchlist } from "@/lib/watchlist";
import { allSections } from "@/lib/market";

export const maxDuration = 60;

// 로그인 사용자의 대시보드 데이터: 공통 시장 섹션 + 본인 관심종목
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const watchlist = await listWatchlist();
  const data = await allSections(watchlist);
  return Response.json(data, { headers: { "cache-control": "private, no-store" } });
}
