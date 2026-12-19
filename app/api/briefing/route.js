import * as Sentry from "@sentry/nextjs";
import { getUser } from "@/lib/supabase/server";
import { listWatchlist } from "@/lib/watchlist";
import { getBriefing } from "@/lib/briefing";
import { geminiConfig } from "@/lib/gemini";

export const maxDuration = 60;

const NO_STORE = { "cache-control": "private, no-store" };

// 대시보드 상단 AI 시황 브리핑 (#31). 서버 캐시로 장중 30분, 장외 3시간에 한 번만 생성한다.
// 시간대별 모드(#40)에 따라 { mode, label }을 함께 돌려준다 (한국 브리핑 / 미국 브리핑).
// GEMINI_API_KEY가 없으면 { enabled: false } → 카드를 숨긴다.
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const config = geminiConfig();
  if (!config.apiKey) return Response.json({ enabled: false }, { headers: NO_STORE });
  try {
    const watchlist = await listWatchlist();
    const briefing = await getBriefing(watchlist, { config });
    return Response.json({ enabled: true, ...briefing }, { headers: NO_STORE });
  } catch (e) {
    console.error("[briefing]", e);
    Sentry.captureException(e, { tags: { area: "briefing" } });
    return Response.json({ enabled: true, error: e?.message || String(e) }, { status: 502, headers: NO_STORE });
  }
}
