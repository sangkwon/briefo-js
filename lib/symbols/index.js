import "server-only";
// 종목 색인: KIS 마스터 파일을 받아 인스턴스 메모리에 둔다. 12시간마다 새로 받아 신규 상장을 반영하고,
// 받기에 실패하면 직전 색인을 계속 쓴다. 동시 요청은 한 번만 받는다.
import { MASTER_BASE, KR_FILES, US_FILES, unzipFirst, parseKrMaster, parseUsMaster } from "./master";
import { buildIndex, searchSymbols } from "./search";

const TTL_MS = 12 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 10_000; // 파일당. 막히거나 느리면 검색만 실패하고 코드 직접 입력은 그대로 된다
let state = { at: 0, index: null, promise: null };

async function download(file) {
  const res = await fetch(`${MASTER_BASE}/${file}.zip`, { cache: "no-store", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return unzipFirst(Buffer.from(await res.arrayBuffer()));
}

async function load() {
  const [kr, us] = await Promise.all([
    Promise.all(KR_FILES.map(async ({ file, tail }) => parseKrMaster(await download(file), tail))),
    Promise.all(US_FILES.map(async (file) => parseUsMaster(await download(file)))),
  ]);
  const items = [...kr.flat(), ...us.flat()];
  if (items.length < 1000) throw new Error(`종목 마스터가 비정상적으로 작습니다 (${items.length}건)`);
  return buildIndex(items);
}

export async function symbolIndex() {
  if (state.index && Date.now() - state.at < TTL_MS) return state.index;
  if (state.promise) return state.promise;
  const prev = state;
  state = {
    ...prev,
    promise: load()
      .then((index) => {
        state = { at: Date.now(), index, promise: null };
        return index;
      })
      .catch((e) => {
        state = { ...prev, promise: null };
        if (prev.index) {
          console.warn("[symbols] 마스터 갱신 실패, 직전 색인 사용:", e.message);
          return prev.index;
        }
        throw e;
      }),
  };
  return state.promise;
}

export async function findSymbols(query, limit) {
  return searchSymbols(await symbolIndex(), query, limit);
}

/**
 * [{ market, symbol }] → { watchlist, unknown }. 이름·거래소를 붙이고, 색인에 없는 종목은 unknown으로 나눈다.
 * 색인을 못 받으면 코드를 이름으로 쓰고 전부 watchlist로 준다 (시세 조회는 코드만으로 된다).
 */
export async function resolveSymbols(symbols) {
  let index;
  try {
    index = await symbolIndex();
  } catch (e) {
    console.warn("[symbols] 색인 없이 코드로 조회:", e.message);
    return { watchlist: symbols.map((s) => ({ ...s, name: s.symbol })), unknown: [] };
  }
  const watchlist = [];
  const unknown = [];
  for (const { market, symbol } of symbols) {
    const hit = index.find((it) => it.market === market && it.symbol === symbol);
    if (hit) watchlist.push({ market, symbol, name: hit.name, ...(hit.exchange ? { exchange: hit.exchange } : {}) });
    else unknown.push({ market, symbol });
  }
  return { watchlist, unknown };
}

export function __resetSymbolIndex() {
  state = { at: 0, index: null, promise: null };
}
