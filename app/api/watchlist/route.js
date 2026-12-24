import { getUser } from "@/lib/supabase/server";
import { listWatchlist, addWatchlistItem, removeWatchlistItem, reorderWatchlist } from "@/lib/watchlist";
import { domesticSymbolInfo, overseasSymbolInfo } from "@/lib/kis/quotes";
import { KR_CODE, US_SYMBOL } from "@/lib/catalog";
import { readJsonObject } from "@/lib/request";

const unauthorized = () => Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
const bad = (msg, status = 400) => Response.json({ error: msg }, { status });

export async function GET() {
  if (!(await getUser())) return unauthorized();
  return Response.json(await listWatchlist());
}

// { market: "KR"|"US", symbol } → KIS로 종목을 확인하고 이름을 붙여 추가
export async function POST(request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = await readJsonObject(request);
  const market = body.market;
  const symbol = String(body.symbol || "").trim().toUpperCase();

  let info;
  try {
    if (market === "KR") {
      if (!KR_CODE.test(symbol)) return bad("국내 종목은 6자리 코드로 입력하세요 (예: 005930)");
      info = { symbol, ...(await domesticSymbolInfo(symbol)), exchange: null };
    } else if (market === "US") {
      if (!US_SYMBOL.test(symbol)) return bad("미국 종목은 티커로 입력하세요 (예: NVDA)");
      info = await overseasSymbolInfo(symbol);
    } else {
      return bad("market은 KR 또는 US 입니다");
    }
  } catch (e) {
    return bad(e.message, e.code === "NOT_FOUND" ? 404 : 502);
  }

  const name = String(body.name || "").trim() || info.name;
  try {
    const item = await addWatchlistItem(user.id, { market, symbol, name, exchange: info.exchange });
    return Response.json(item, { status: 201 });
  } catch (e) {
    if (e.code === "23505") return bad("이미 관심종목에 있습니다", 409);
    throw e;
  }
}

// ?id=123
export async function DELETE(request) {
  if (!(await getUser())) return unauthorized();
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return bad("id가 필요합니다");
  await removeWatchlistItem(id);
  return new Response(null, { status: 204 });
}

// { ids: [3, 1, 2] } 순서로 정렬
export async function PUT(request) {
  if (!(await getUser())) return unauthorized();
  const { ids } = await readJsonObject(request);
  if (!Array.isArray(ids) || !ids.every((x) => Number.isInteger(x))) return bad("ids 배열이 필요합니다");
  await reorderWatchlist(ids);
  return new Response(null, { status: 204 });
}
