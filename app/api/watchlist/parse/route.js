import * as Sentry from "@sentry/nextjs";
import { getUser } from "@/lib/supabase/server";
import { listWatchlist } from "@/lib/watchlist";
import { geminiConfig } from "@/lib/gemini";
import { findSymbols } from "@/lib/symbols";
import { MAX_TEXT, extractTargets, resolveTargets } from "@/lib/nl-add";
import { readJsonObject } from "@/lib/request";

export const maxDuration = 60;

const NO_STORE = { "cache-control": "private, no-store" };

// 자연어로 관심종목 추가·제거 (#33): { text } → 후보. 실제 추가·삭제는 편집기가 사용자가 확인한 뒤 /api/watchlist로 한다.
export async function POST(request) {
  if (!(await getUser())) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const config = geminiConfig();
  if (!config.apiKey) return Response.json({ enabled: false, error: "GEMINI_API_KEY가 없어 쓸 수 없습니다" }, { status: 503, headers: NO_STORE });
  const { text } = await readJsonObject(request);
  const input = String(text || "").trim().slice(0, MAX_TEXT);
  if (!input) return Response.json({ error: "문장을 입력하세요" }, { status: 400, headers: NO_STORE });
  try {
    const [targets, owned] = await Promise.all([extractTargets(input, { config }), listWatchlist()]);
    const candidates = await resolveTargets(targets, findSymbols, owned);
    return Response.json({ enabled: true, candidates }, { headers: NO_STORE });
  } catch (e) {
    Sentry.captureException(e, { tags: { area: "nl-add" } });
    return Response.json({ error: e?.message || String(e) }, { status: 502, headers: NO_STORE });
  }
}
