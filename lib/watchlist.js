import "server-only";
import { createClient } from "./supabase/server";

const COLUMNS = "id, market, symbol, name, exchange, position";

/** 로그인 사용자의 관심종목 (RLS로 본인 것만) */
export async function listWatchlist() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("watchlist_items").select(COLUMNS).order("position").order("id");
  if (error) throw error;
  return data;
}

export async function addWatchlistItem(userId, { market, symbol, name, exchange = null }) {
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("watchlist_items")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("watchlist_items")
    .insert({ user_id: userId, market, symbol, name, exchange, position: (last?.position ?? 0) + 1 })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

export async function removeWatchlistItem(id) {
  const supabase = await createClient();
  const { error } = await supabase.from("watchlist_items").delete().eq("id", id);
  if (error) throw error;
}

/** ids 순서대로 position을 다시 매긴다 */
export async function reorderWatchlist(ids) {
  const supabase = await createClient();
  const results = await Promise.all(
    ids.map((id, i) => supabase.from("watchlist_items").update({ position: i + 1 }).eq("id", id)),
  );
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
}
