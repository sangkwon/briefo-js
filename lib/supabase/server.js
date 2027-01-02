import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, supabaseConfigured } from "./env";

/** 요청 사용자의 세션으로 동작하는 클라이언트 (RLS 적용). 요청마다 새로 만든다. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component에서는 쿠키를 쓸 수 없다. 세션 갱신은 proxy.js가 맡는다.
        }
      },
    },
  });
}

/** 로그인 사용자 { id, email, sessionId } 또는 null */
export async function getUser() {
  if (!supabaseConfigured()) return null;
  // getClaims()가 JWT 만료 확인에 Date.now()를 쓴다. Cache Components 프리렌더에서 막히지 않도록
  // 여기서 동적 경계를 만든다 (실제 요청에서는 바로 통과).
  await io();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  return c ? { id: c.sub, email: c.email, sessionId: c.session_id } : null;
}
