import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// 로그인 메일의 링크가 돌아오는 곳: ?code= 를 세션으로 바꾼다
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/`);
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
