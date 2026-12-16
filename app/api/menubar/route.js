import { adminClient } from "@/lib/supabase/admin";
import { hashSwiftbarToken, bearerSwiftbarToken } from "@/lib/swiftbar-token";
import { plainData } from "@/lib/market";
import { plainText } from "@/lib/format";

const noStore = { "cache-control": "private, no-store" };
const unauthorized = () => Response.json({ error: "메뉴바 토큰이 없거나 유효하지 않습니다" }, { status: 401, headers: noStore });
const unavailable = () => Response.json({ error: "토큰 저장소를 사용할 수 없습니다" }, { status: 503, headers: noStore });

export async function GET(request) {
  const token = bearerSwiftbarToken(request.headers);
  if (!token) return unauthorized();

  const market = new URL(request.url).searchParams.get("market");
  if (market !== "KR" && market !== "US") {
    return Response.json({ error: "market은 KR 또는 US여야 합니다" }, { status: 400, headers: noStore });
  }

  const admin = adminClient();
  if (!admin) return unavailable();

  const { data: tokenRow, error: tokenError } = await admin
    .from("swiftbar_tokens")
    .select("user_id")
    .eq("token_hash", hashSwiftbarToken(token))
    .maybeSingle();
  if (tokenError) throw tokenError;
  if (!tokenRow) return unauthorized();

  const { data: watchlist, error: watchlistError } = await admin
    .from("watchlist_items")
    .select("market,symbol,name,exchange")
    .eq("user_id", tokenRow.user_id)
    .order("position")
    .order("id");
  if (watchlistError) throw watchlistError;

  const sections = market === "KR" ? ["KR_INDEX", "KR_STOCK"] : ["US_INDEX", "US_STOCK"];
  const data = await plainData(watchlist, sections);
  return new Response(plainText(data), {
    headers: { "content-type": "text/plain; charset=utf-8", ...noStore },
  });
}
