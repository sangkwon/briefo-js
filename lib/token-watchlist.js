import "server-only";
import { adminClient } from "./supabase/admin";
import { bearerSwiftbarToken, hashSwiftbarToken } from "./swiftbar-token";

/**
 * 읽기 전용 토큰(Authorization: Bearer brf_…) 소유자의 관심종목. /api/menubar와 /api/plain이 같이 쓴다.
 * → { watchlist } 또는 { status, error } (401 토큰 없음·무효, 503 저장소 없음). DB 오류는 던진다.
 */
export async function tokenWatchlist(headers) {
  const unauthorized = { status: 401, error: "메뉴바 토큰이 없거나 유효하지 않습니다" };
  const token = bearerSwiftbarToken(headers);
  if (!token) return unauthorized;

  const admin = adminClient();
  if (!admin) return { status: 503, error: "토큰 저장소를 사용할 수 없습니다" };

  const { data: tokenRow, error: tokenError } = await admin
    .from("swiftbar_tokens")
    .select("user_id")
    .eq("token_hash", hashSwiftbarToken(token))
    .maybeSingle();
  if (tokenError) throw tokenError;
  if (!tokenRow) return unauthorized;

  return { watchlist: await userWatchlist(admin, tokenRow.user_id) };
}

/** 세션 없이 서버 권한으로 읽는 한 계정의 관심종목 */
export async function userWatchlist(admin, userId) {
  const { data, error } = await admin
    .from("watchlist_items")
    .select("market,symbol,name,exchange")
    .eq("user_id", userId)
    .order("position")
    .order("id");
  if (error) throw error;
  return data;
}
