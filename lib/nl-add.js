// 자연어로 관심종목 추가 (#33)
// "엔비디아랑 하이닉스 추가해줘" → Gemini(무료 키, JSON 모드)가 종목 이름·시장만 뽑고,
// 실제 종목코드는 기존 종목 검색(#18, KIS 마스터 색인)으로 찾는다. 그래서 없는 코드를 지어내지 않는다.
// 바로 추가하지 않고 후보를 돌려주어 사용자가 확인하게 한다.
import { geminiConfig, geminiGenerate } from "./gemini";

export const MAX_TEXT = 200;
export const MAX_TARGETS = 10;
const OPTIONS = 4;

export const SYSTEM_PROMPT = `사용자 문장에서 관심종목에 추가하려는 종목을 모두 뽑는다.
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
    },
    required: ["query", "market"],
  },
};

/** 모델 응답 정리: 형식이 맞는 것만, 중복 제거, 최대 MAX_TARGETS개 */
export function cleanTargets(items) {
  const seen = new Set();
  const out = [];
  for (const it of Array.isArray(items) ? items : []) {
    const query = typeof it?.query === "string" ? it.query.trim().slice(0, 50) : "";
    const market = it?.market === "KR" || it?.market === "US" ? it.market : null;
    const key = `${market}:${query.toLowerCase()}`;
    if (!query || !market || seen.has(key)) continue;
    seen.add(key);
    out.push({ query, market });
    if (out.length >= MAX_TARGETS) break;
  }
  return out;
}

export async function extractTargets(text, { config = geminiConfig(), fetchImpl } = {}) {
  const items = await geminiGenerate(text, { apiKey: config.apiKey, model: config.model, system: SYSTEM_PROMPT, schema: TARGETS_SCHEMA, fetchImpl });
  return cleanTargets(items);
}

/**
 * 각 대상을 종목 검색으로 실제 종목에 연결한다. 모델이 짚은 시장의 결과를 앞에 둔다.
 * find(query, limit) → [{ market, symbol, name, ... }]
 * 결과: [{ query, market, options: [...], pick: options[0] | null }] (종목이 겹치면 한 번만)
 */
export async function resolveTargets(targets, find) {
  const taken = new Set();
  const out = [];
  for (const t of targets) {
    const hits = await find(t.query, 10);
    const ordered = [...hits.filter((h) => h.market === t.market), ...hits.filter((h) => h.market !== t.market)];
    const options = ordered.slice(0, OPTIONS).map(({ market, symbol, name }) => ({ market, symbol, name }));
    const pick = options.find((o) => !taken.has(`${o.market}:${o.symbol}`)) || null;
    if (pick) taken.add(`${pick.market}:${pick.symbol}`);
    if (options.length && !pick) continue; // 앞에서 이미 고른 종목
    out.push({ query: t.query, market: t.market, options, pick });
  }
  return out;
}
