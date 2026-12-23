import { tokenWatchlist } from "@/lib/token-watchlist";
import { plainData } from "@/lib/market";
import { plainText } from "@/lib/format";

const noStore = { "cache-control": "private, no-store" };
const sections = ["KR_INDEX", "KR_STOCK", "US_INDEX", "US_STOCK"];
const usIndexIds = new Set(["SPX", "NDX", "DJI"]);

export async function GET(request) {
  const { watchlist, status, error } = await tokenWatchlist(request.headers);
  if (error) return Response.json({ error }, { status, headers: noStore });

  const data = await plainData(watchlist, sections);
  data.usIndexes = data.usIndexes?.filter((index) => usIndexIds.has(index.id));
  return new Response(plainText(data), {
    headers: { "content-type": "text/plain; charset=utf-8", ...noStore },
  });
}
