import { getUser } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** 일회용 코드로 로그인한 내 기기 목록 */
export async function GET() {
  const user = await getUser();
  if (!user) return json({ error: "로그인이 필요합니다" }, 401);
  const admin = adminClient();
  if (!admin) return json({ error: "기기 목록을 사용할 수 없습니다" }, 503);

  const { data, error } = await admin
    .from("login_devices")
    .select("session_id,name,connected_at")
    .eq("user_id", user.id)
    .order("connected_at", { ascending: false });
  if (error) throw error;
  return json({
    devices: data.map((d) => ({
      id: d.session_id,
      name: d.name,
      connectedAt: d.connected_at,
      current: d.session_id === user.sessionId,
    })),
  });
}

/** 기기 연결 해제(?id=). 그 기기의 세션을 끝낸다 */
export async function DELETE(request) {
  const user = await getUser();
  if (!user) return json({ error: "로그인이 필요합니다" }, 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!UUID.test(id)) return json({ error: "기기를 확인하세요" }, 400);
  const admin = adminClient();
  if (!admin) return json({ error: "기기 목록을 사용할 수 없습니다" }, 503);

  // 이미 끊긴 기기면 false가 오지만 결과는 같으므로 성공으로 본다
  const { error } = await admin.rpc("revoke_login_device", { p_user_id: user.id, p_session_id: id });
  if (error) throw error;
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
