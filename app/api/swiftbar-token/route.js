import { getUser } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { createSwiftbarToken, hashSwiftbarToken } from "@/lib/swiftbar-token";

const noStore = { "cache-control": "no-store" };
const unauthorized = () => Response.json({ error: "로그인이 필요합니다" }, { status: 401, headers: noStore });
const unavailable = () => Response.json({ error: "토큰 저장소를 사용할 수 없습니다" }, { status: 503, headers: noStore });

export async function GET() {
  const user = await getUser();
  if (!user) return unauthorized();
  const admin = adminClient();
  if (!admin) return unavailable();

  const { data, error } = await admin
    .from("swiftbar_tokens")
    .select("created_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;

  return Response.json({ configured: !!data, createdAt: data?.created_at || null }, { headers: noStore });
}

export async function POST() {
  const user = await getUser();
  if (!user) return unauthorized();
  const admin = adminClient();
  if (!admin) return unavailable();

  const token = createSwiftbarToken();
  const createdAt = new Date().toISOString();
  const { error } = await admin.from("swiftbar_tokens").upsert(
    {
      user_id: user.id,
      token_hash: hashSwiftbarToken(token),
      created_at: createdAt,
    },
    { onConflict: "user_id" },
  );
  if (error) throw error;

  return Response.json({ token, createdAt }, { headers: noStore });
}

export async function DELETE() {
  const user = await getUser();
  if (!user) return unauthorized();
  const admin = adminClient();
  if (!admin) return unavailable();

  const { error } = await admin.from("swiftbar_tokens").delete().eq("user_id", user.id);
  if (error) throw error;

  return new Response(null, { status: 204, headers: noStore });
}
