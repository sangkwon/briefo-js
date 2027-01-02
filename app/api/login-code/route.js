import { getUser } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { createLoginCode, hashLoginCode, LOGIN_CODE_TTL_MS } from "@/lib/login-code";

const noStore = { "cache-control": "no-store" };

/** 로그인한 사용자의 일회용 로그인 코드 발급 (#80). 이전 코드는 무효가 된다 */
export async function POST() {
  const user = await getUser();
  if (!user) return Response.json({ error: "로그인이 필요합니다" }, { status: 401, headers: noStore });
  const admin = adminClient();
  if (!admin) return Response.json({ error: "코드 저장소를 사용할 수 없습니다" }, { status: 503, headers: noStore });

  const code = createLoginCode();
  const expiresAt = new Date(Date.now() + LOGIN_CODE_TTL_MS).toISOString();
  const { error } = await admin
    .from("login_codes")
    .upsert({ user_id: user.id, code_hash: hashLoginCode(code), expires_at: expiresAt }, { onConflict: "user_id" });
  if (error) throw error;

  return Response.json({ code, expiresInMs: LOGIN_CODE_TTL_MS }, { headers: noStore });
}
