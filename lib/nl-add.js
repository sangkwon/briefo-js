// 자연어로 관심종목 추가·제거 (#33)
// "엔비디아랑 하이닉스 추가해줘" → Gemini(무료 키, JSON 모드)가 종목 이름·시장만 뽑고,
// 실제 종목코드는 기존 종목 검색(#18, KIS 마스터 색인)으로 찾는다. 그래서 없는 코드를 지어내지 않는다.
// 제거는 사용자의 관심종목 중에서 찾는다. 바로 반영하지 않고 후보를 돌려주어 사용자가 확인하게 한다.
import { geminiConfig, geminiGenerate } from "./gemini";

export const MAX_TEXT = 200;
export const MAX_TARGETS = 10;
const OPTIONS = 4;

export const SYSTEM_PROMPT = `사용자 문장에서 관심종목에 추가하거나 제거하려는 종목을 모두 뽑는다.
- action: 추가·넣기·등록이면 add, 제거·삭제·빼기·지우기면 remove. 한 문장에 둘 다 있을 수 있다.
- 국내 상장 종목은 market=KR, query는 정식 한글 종목명 (예: "하이닉스" → "SK하이닉스", "삼전" → "삼성전자").
- 미국 상장 종목은 market=US, query는 티커 (예: "엔비디아" → "NVDA", "애플" → "AAPL").
- 사용자가 코드·티커를 직접 쓰면 그대로 쓴다.
- 종목이 아닌 말(추가해줘, 그리고 등)은 무시한다. 종목이 없으면 빈 배열.
- 같은 종목은 한 번만.`;

export const TARGETS_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING" },
      market: { type: "STRING", enum: ["KR", "US"] },
      action: { type: "STRING", enum: ["add", "remove"] },
    },
    required: ["query", "market", "action"],
  },
};

/** 모델 응답 정리: 형식이 맞는 것만, 중복 제거, 최대 MAX_TARGETS개 */
export function cleanTargets(items) {
  const seen = new Set();
  const out = [];
  for (const it of Array.isArray(items) ? items : []) {
    const query = typeof it?.query === "string" ? it.query.trim().slice(0, 50) : "";
    const market = it?.market === "KR" || it?.market === "US" ? it.market : null;
    const action = it?.action === "remove" ? "remove" : "add";
    const key = `${action}:${market}:${query.toLowerCase()}`;
    if (!query || !market || seen.has(key)) continue;
    seen.add(key);
    out.push({ query, market, action });
    if (out.length >= MAX_TARGETS) break;
  }
  return out;
}

export async function extractTargets(text, { config = geminiConfig(), fetchImpl } = {}) {
  const items = await geminiGenerate(text, { apiKey: config.apiKey, model: config.model, system: SYSTEM_PROMPT, schema: TARGETS_SCHEMA, fetchImpl });
  return cleanTargets(items);
}

const keyOf = (o) => `${o.market}:${o.symbol}`;
const norm = (s) => String(s || "").toLowerCase().replace(/\s/g, "");

/** 제거 대상: 종목 검색 결과 중 관심종목에 있는 것, 없으면 관심종목 이름에 query가 들어간 것 */
function ownedMatches(query, hits, owned) {
  const byKey = new Map(owned.map((o) => [keyOf(o), o]));
  const fromHits = hits.map((h) => byKey.get(keyOf(h))).filter(Boolean);
  const q = norm(query);
  const byName = owned.filter((o) => norm(o.name).includes(q) || norm(o.symbol) === q);
  return [...new Set([...fromHits, ...byName])];
}

/**
 * 각 대상을 실제 종목에 연결한다.
 * - add: 종목 검색 결과(모델이 짚은 시장을 앞에)에서 고른다
 * - remove: 사용자의 관심종목(owned) 중에서 고른다. 없으면 pick 없음
 * find(query, limit) → [{ market, symbol, name, ... }], owned: [{ id, market, symbol, name }]
 * 결과: [{ action, query, market, options: [...], pick: options[0] | null }] (같은 동작·종목은 한 번만)
 */
export async function resolveTargets(targets, find, owned = []) {
  const taken = new Set();
  const out = [];
  for (const t of targets) {
    const action = t.action || "add";
    // 제거는 관심종목 이름으로도 찾을 수 있으므로 종목 검색이 실패해도 계속한다
    const hits = await find(t.query, 10).catch((e) => {
      if (action === "remove") return [];
      throw e;
    });
    let options;
    if (action === "remove") {
      options = ownedMatches(t.query, hits, owned)
        .slice(0, OPTIONS)
        .map(({ id, market, symbol, name }) => ({ id, market, symbol, name }));
    } else {
      const ordered = [...hits.filter((h) => h.market === t.market), ...hits.filter((h) => h.market !== t.market)];
      options = ordered.slice(0, OPTIONS).map(({ market, symbol, name }) => ({ market, symbol, name }));
    }
    const pick = options.find((o) => !taken.has(`${action}:${keyOf(o)}`)) || null;
    if (pick) taken.add(`${action}:${keyOf(pick)}`);
    if (options.length && !pick) continue; // 앞에서 이미 고른 종목
    out.push({ action, query: t.query, market: t.market, options, pick });
  }
  return out;
}
