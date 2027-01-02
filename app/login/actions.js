"use server";

import { headers } from "next/headers";
import { isAllowedEmail } from "@/lib/allowed-emails";
import { createClient } from "@/lib/supabase/server";

async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** 이메일로 로그인 링크 보내기. ALLOWED_EMAILS가 있으면 그 주소만 허용 */
export async function sendLoginLink(_prev, formData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "이메일 주소를 확인하세요" };

  if (!isAllowedEmail(email)) return { error: "허용되지 않은 이메일입니다" };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${await siteOrigin()}/auth/callback` },
  });
  if (error) return { error: `메일 전송 실패: ${error.message}` };
  return { sent: email };
}
