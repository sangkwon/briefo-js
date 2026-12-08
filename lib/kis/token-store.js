import "server-only";
import { setTokenStore } from "./client";
import { adminClient } from "../supabase/admin";

// KIS 토큰을 Supabase(kis_token 테이블, 행 하나)에 보관해 서버리스 인스턴스끼리 공유한다.
const db = adminClient();
if (db) {
  setTokenStore({
    async get() {
      const { data, error } = await db.from("kis_token").select("token, expires_at").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data ? { token: data.token, expiresAt: Date.parse(data.expires_at) } : null;
    },
    async set({ token, expiresAt }) {
      const { error } = await db
        .from("kis_token")
        .upsert({ id: 1, token, expires_at: new Date(expiresAt).toISOString(), updated_at: new Date().toISOString() });
      if (error) throw error;
    },
  });
}
