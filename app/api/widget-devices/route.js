import { getUser } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** 위젯을 연결한 내 안드로이드 기기 목록 (#82) */
export async function GET() {
  const user = await getUser();
  if (!user) return json({ error: "로그인이 필요합니다" }, 401);
  const admin = adminClient();
  if (!admin) return json({ error: "기기 목록을 사용할 수 없습니다" }, 503);

  const { data, error } = await admin
    .from("widget_devices")
    .select("id,name,connected_at")
    .eq("user_id", user.id)
    .order("connected_at", { ascending: false });
  if (error) throw error;
  return json({ devices: data.map((d) => ({ id: d.id, name: d.name, connectedAt: d.connected_at })) });
}

/** 위젯 연결 해제(?id=). 그 기기의 토큰은 바로 쓸 수 없게 된다 */
export async function DELETE(request) {
  const user = await getUser();
  if (!user) return json({ error: "로그인이 필요합니다" }, 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!UUID.test(id)) return json({ error: "기기를 확인하세요" }, 400);
  const admin = adminClient();
  if (!admin) return json({ error: "기기 목록을 사용할 수 없습니다" }, 503);

  const { error } = await admin.from("widget_devices").delete().eq("user_id", user.id).eq("id", id);
  if (error) throw error;
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
