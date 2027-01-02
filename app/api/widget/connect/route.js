import { redeemCode } from "@/lib/redeem-code";
import { readJsonObject } from "@/lib/request";
import { createWidgetToken, hashWidgetToken, widgetDeviceName } from "@/lib/widget-token";

const noStore = { "cache-control": "no-store" };
const fail = (status, error) => Response.json({ error }, { status, headers: noStore });

/** 일회용 코드를 이 기기의 위젯 토큰으로 바꾼다 (#82). 토큰으로는 시세 조회와 자기 연결 해제만 할 수 있다 */
export async function POST(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "잘못된 요청입니다");
  const body = await readJsonObject(request);
  const owner = await redeemCode(request, body.code);
  if (owner.error) return fail(owner.status, owner.error);

  const token = createWidgetToken();
  const { error } = await owner.admin
    .from("widget_devices")
    .insert({ user_id: owner.userId, token_hash: hashWidgetToken(token), name: widgetDeviceName(body.name) });
  if (error) throw error;
  return Response.json({ token }, { headers: noStore });
}
