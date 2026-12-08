import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

const SECRET = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

let admin = null;
/** RLS를 우회하는 서버 전용 클라이언트. KIS 토큰 공유 저장에만 쓴다. */
export function adminClient() {
  if (!SUPABASE_URL || !SECRET) return null;
  admin ??= createClient(SUPABASE_URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
