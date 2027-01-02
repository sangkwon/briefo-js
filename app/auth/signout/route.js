import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request) {
  const supabase = await createClient();
  // 누른 기기만 로그아웃한다. 기본값(global)은 아이폰 앱 등 다른 기기까지 모두 로그아웃시킨다
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
