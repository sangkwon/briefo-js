import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, supabaseConfigured } from "./env";

// 로그인 없이 열리는 경로. 대시보드(/)는 로그아웃 상태면 공용 지수만 보여준다 (#42)
const PUBLIC_PREFIXES = ["/login", "/auth", "/api/"];
const isPublic = (path) => path === "/" || PUBLIC_PREFIXES.some((p) => path.startsWith(p));

// 로그인과 무관한 공개 캐시 응답. 세션 갱신 쿠키(Set-Cookie)가 섞이지 않게 세션을 건드리지 않는다.
const SESSIONLESS_PATHS = ["/api/plain", "/api/market"];

/** 세션 쿠키를 갱신하고, 로그인 안 한 페이지 요청은 / 를 빼고 /login 으로 보낸다. API는 각 라우트가 401을 준다. */
export async function updateSession(request) {
  let response = NextResponse.next({ request });
  const path = request.nextUrl.pathname;
  if (!supabaseConfigured() || SESSIONLESS_PATHS.includes(path)) return response;

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // createServerClient와 getClaims 사이에 다른 코드를 넣지 말 것 (세션 갱신 타이밍)
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user && !isPublic(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}
