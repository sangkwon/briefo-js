import "server-only";
import { ipAddress } from "@vercel/functions";
import { isAllowedEmail } from "./allowed-emails";
import { hashLoginCode, hashLoginIp, normalizeLoginCode } from "./login-code";
import { adminClient } from "./supabase/admin";

/**
 * 일회용 코드를 써서 없애고 코드 주인을 돌려준다 (로그인 #80, 위젯 연결 #82 공용).
 * → { admin, userId, email } 또는 { status, error }. DB 오류는 던진다.
 * 코드는 오류 메시지·로그에 넣지 않는다.
 */
export async function redeemCode(request, input) {
  const code = normalizeLoginCode(input);
  if (!code) return { status: 400, error: "코드 8자리를 확인하세요" };
  const admin = adminClient();
  if (!admin) return { status: 503, error: "코드 저장소를 사용할 수 없습니다" };

  const { data, error } = await admin
    .rpc("redeem_login_code", { p_code_hash: hashLoginCode(code), p_ip_hash: hashLoginIp(ipAddress(request)) })
    .single();
  if (error) throw error;
  if (data.status === "limited") return { status: 429, error: "시도가 너무 많습니다. 10분 뒤 다시 시도하세요" };
  if (data.status !== "ok") return { status: 401, error: "코드가 틀렸거나 만료되었습니다. 새 코드를 만들어 주세요" };

  const { data: owner, error: ownerError } = await admin.auth.admin.getUserById(data.owner_id);
  if (ownerError) throw ownerError;
  const email = owner.user.email;
  if (!email || !isAllowedEmail(email)) return { status: 403, error: "허용되지 않은 계정입니다" };
  return { admin, userId: data.owner_id, email };
}
