import * as Sentry from "@sentry/nextjs";
import { getUser } from "@/lib/supabase/server";
import { findSymbols, symbolIndex } from "@/lib/symbols";

export const maxDuration = 60;

// 관심종목 편집기 자동완성: ?q=삼성전자 / ?q=apple. 로그인 필요.
// q가 비어 있으면 색인만 미리 불러온다(편집기를 열 때 호출해 첫 검색을 빠르게).
export async function GET(request) {
  if (!(await getUser())) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 50);
  try {
    if (!q) {
      await symbolIndex();
      return Response.json([], { headers: { "cache-control": "private, no-store" } });
    }
    return Response.json(await findSymbols(q, 10), { headers: { "cache-control": "private, max-age=60" } });
  } catch (e) {
    Sentry.captureException(e, { tags: { area: "symbols" } });
    return Response.json({ error: `종목 목록을 불러오지 못했습니다: ${e.message}` }, { status: 502 });
  }
}
