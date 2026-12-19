import * as Sentry from "@sentry/nextjs";
import { getUser } from "@/lib/supabase/server";
import { listWatchlist } from "@/lib/watchlist";
import { geminiConfig } from "@/lib/gemini";
import { getMoverReasons } from "@/lib/movers";

export const maxDuration = 60;

const NO_STORE = { "cache-control": "private, no-store" };

// 등락 ±3% 관심종목의 "왜 움직였나" 한 줄 (#32). 키가 없으면 { enabled: false }
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const config = geminiConfig();
  if (!config.apiKey) return Response.json({ enabled: false }, { headers: NO_STORE });
  try {
    const watchlist = await listWatchlist();
    const result = await getMoverReasons(watchlist, { config });
    return Response.json({ enabled: true, ...result }, { headers: NO_STORE });
  } catch (e) {
    console.error("[movers]", e);
    Sentry.captureException(e, { tags: { area: "movers" } });
    return Response.json({ enabled: true, error: e?.message || String(e) }, { status: 502, headers: NO_STORE });
  }
}
