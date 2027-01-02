import { ipAddress } from "@vercel/functions";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/allowed-emails";
import { hashLoginCode, hashLoginIp, normalizeLoginCode } from "@/lib/login-code";
import { deviceName } from "@/lib/login-device";
import { readJsonObject } from "@/lib/request";

const fail = (status, error) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

/**
 * 일회용 코드를 이 브라우저(홈화면 앱)의 로그인 세션으로 바꾼다 (#80).
 * 서버 액션은 개발 서버가 인자를 로그에 남기므로 라우트로 둔다. 코드는 오류 메시지·로그에 넣지 않는다.
 */
export async function POST(request) {
  // 다른 사이트의 폼이 보내는 요청을 막는다 (JSON은 CORS 사전 요청이 필요하다)
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "잘못된 요청입니다");

  const code = normalizeLoginCode((await readJsonObject(request)).code);
  if (!code) return fail(400, "코드 8자리를 확인하세요");
  const admin = adminClient();
  if (!admin) return fail(503, "코드 저장소를 사용할 수 없습니다");

  const { data, error } = await admin
    .rpc("redeem_login_code", { p_code_hash: hashLoginCode(code), p_ip_hash: hashLoginIp(ipAddress(request)) })
    .single();
  if (error) throw error;
  if (data.status === "limited") return fail(429, "시도가 너무 많습니다. 10분 뒤 다시 시도하세요");
  if (data.status !== "ok") return fail(401, "코드가 틀렸거나 만료되었습니다. 새 코드를 만들어 주세요");

  const { data: owner, error: ownerError } = await admin.auth.admin.getUserById(data.owner_id);
  if (ownerError) throw ownerError;
  const email = owner.user.email;
  if (!email || !isAllowedEmail(email)) return fail(403, "허용되지 않은 계정입니다");

  // 메일을 보내지 않고 로그인 토큰만 만들어, 쿠키를 쓰는 클라이언트에서 바로 세션으로 바꾼다
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError) throw linkError;
  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: link.properties.hashed_token,
    type: "email",
  });
  if (verifyError) throw verifyError;

  // 세션은 서버가 만들어 auth.sessions의 User-Agent가 기기와 다르므로, 연결 기기를 따로 기록한다
  const { data: session, error: claimsError } = await supabase.auth.getClaims();
  const { error: deviceError } = claimsError
    ? { error: claimsError }
    : await admin.from("login_devices").insert({
        session_id: session.claims.session_id,
        user_id: data.owner_id,
        name: deviceName(request.headers.get("user-agent")),
      });
  if (deviceError) {
    // 목록에 없어 해제할 수 없는 세션은 남기지 않는다
    await supabase.auth.signOut({ scope: "local" });
    throw deviceError;
  }

  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
