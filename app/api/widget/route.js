import { widgetSections } from "@/lib/market";
import { adminClient } from "@/lib/supabase/admin";
import { userWatchlist } from "@/lib/token-watchlist";
import { widgetJson } from "@/lib/widget";
import { bearerWidgetToken, hashWidgetToken } from "@/lib/widget-token";

export const maxDuration = 60;

const noStore = { "cache-control": "private, no-store" };
const fail = (status, error) => Response.json({ error }, { status, headers: noStore });
const UNAUTHORIZED = "위젯 연결이 해제되었습니다. 앱에서 다시 연결하세요";

/** 안드로이드 위젯 시세 (#82): 지수 3개와 토큰 주인의 관심종목 */
export async function GET(request) {
  const token = bearerWidgetToken(request.headers);
  if (!token) return fail(401, UNAUTHORIZED);
  const admin = adminClient();
  if (!admin) return fail(503, "토큰 저장소를 사용할 수 없습니다");

  const { data: device, error } = await admin
    .from("widget_devices")
    .select("user_id")
    .eq("token_hash", hashWidgetToken(token))
    .maybeSingle();
  if (error) throw error;
  if (!device) return fail(401, UNAUTHORIZED);

  const data = await widgetSections(await userWatchlist(admin, device.user_id));
  return Response.json(widgetJson(data), { headers: noStore });
}

/** 앱에서 누른 연결 해제. 이 토큰만 지운다 */
export async function DELETE(request) {
  const token = bearerWidgetToken(request.headers);
  if (!token) return fail(401, UNAUTHORIZED);
  const admin = adminClient();
  if (!admin) return fail(503, "토큰 저장소를 사용할 수 없습니다");

  const { error } = await admin.from("widget_devices").delete().eq("token_hash", hashWidgetToken(token));
  if (error) throw error;
  return new Response(null, { status: 204, headers: noStore });
}
