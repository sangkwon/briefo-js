// 등락 ±3% 관심종목 "왜 움직였나" 한 줄 (#32)
// GEMINI_SEARCH_API_KEY(유료 프로젝트)가 있으면 Google 검색 그라운딩으로 당일 뉴스까지 근거로 쓴다.
// 없으면 무료 키로 시세 데이터(지수·같은 업종 종목·투자자별 순매수)만으로 추론한다 (무료 티어는 검색이 429로 막힘).
// 크게 움직인 종목을 한 번의 Gemini 호출(JSON 모드)로 묶어 처리하고, 결과는 브리핑과 같은 주기로 캐시한다.
import { createHash } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { cached } from "./cache";
import { plainData } from "./market";
import { plainText } from "./format";
import { PLAIN_SECTIONS } from "./plain";
import { geminiConfig, geminiGenerate } from "./gemini";
import { briefingTtl } from "./briefing";

export const MOVE_THRESHOLD = 3; // %

/** 등락률 절댓값이 기준 이상인 관심종목 카드 */
export function pickMovers(data, threshold = MOVE_THRESHOLD) {
  return [...(data.krStocks || []), ...(data.usStocks || [])].filter(
    (c) => !c.error && typeof c.changePct === "number" && Math.abs(c.changePct) >= threshold,
  );
}

export const SYSTEM_PROMPT = `너는 개인 투자자 대시보드에서 크게 움직인 종목의 등락 이유를 한 줄로 설명한다.
주어진 시세 데이터만 근거로 쓴다: 시장 지수 등락, 같은 업종·테마로 보이는 다른 종목의 등락, 해외 지수(반도체 지수 등)와 환율, 외국인·기관 순매수(억원).
규칙:
- 종목마다 한국어 대화체(~요) 한 문장, 70자 이내.
- 뉴스·공시·실적 같은 데이터에 없는 사실은 지어내지 않는다. 근거가 약하면 "뚜렷한 근거는 데이터에 없어요"처럼 솔직히 쓴다.
- "~영향으로 보여요"처럼 단정하지 않는다. 투자 권유는 하지 않는다.
- 요청한 종목만, 요청한 id 그대로 돌려준다.`;

export const SEARCH_SYSTEM_PROMPT = `너는 개인 투자자 대시보드에서 크게 움직인 종목의 등락 이유를 한 줄로 설명한다.
Google 검색으로 해당 거래일 전후의 뉴스·공시를 찾아 근거로 쓰고, 주어진 시세 데이터(지수, 같은 업종 종목, 외국인·기관 순매수)로 보완한다.
규칙:
- 종목마다 한국어 대화체(~요) 한 문장, 80자 이내. 핵심 원인(뉴스 내용)을 먼저 쓴다.
- 검색으로 확인되지 않은 내용은 지어내지 않는다. 관련 뉴스를 못 찾으면 시세·수급으로만 추론하고 "~로 보여요"로 맺는다.
- 투자 권유는 하지 않는다.
- 요청한 종목만, 요청한 id 그대로 돌려준다.
- 출력은 JSON 배열 하나만: [{"id": "...", "reason": "..."}]`;

const hash = (s, n) => createHash("sha1").update(s).digest("hex").slice(0, n);

export const REASONS_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: { id: { type: "STRING" }, reason: { type: "STRING" } },
    required: ["id", "reason"],
  },
};

const ymdIn = (t, timeZone) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));

/** 등락이 난 거래일(현지 날짜, YYYY-MM-DD). 국내는 KST, 해외는 뉴욕 기준 */
export function tradeDate(card, asOf) {
  if (card.sessionDate?.length === 8) return `${card.sessionDate.slice(0, 4)}-${card.sessionDate.slice(4, 6)}-${card.sessionDate.slice(6)}`;
  const t = card.series?.at(-1)?.t ?? Date.parse(asOf);
  if (!Number.isFinite(t)) return "-";
  return ymdIn(t, card.section === "US_STOCK" ? "America/New_York" : "Asia/Seoul");
}

export function moversPrompt(plain, movers, { search = false, asOf } = {}) {
  const list = movers
    .map((c) => `- id=${c.id} | ${c.name}(${c.symbol}) | ${tradeDate(c, asOf)} | ${c.changePct > 0 ? "+" : ""}${c.changePct}%`)
    .join("\n");
  const data = `아래는 시세 데이터다 (파이프 구분, AS_OF는 한국 시각).\n\n${plain}`;
  if (!search) return `설명할 종목:\n${list}\n\n${data}`;
  // 검색 모드: 데이터를 앞에 두고, 종목별로 반드시 검색하라는 지시를 마지막에 둔다
  return `${data}\n\n설명할 종목 (id | 이름(코드) | 거래일 | 등락률):\n${list}\n\n종목마다 빠짐없이 "<종목명> 주가 <거래일> 하락(또는 상승) 이유"처럼 Google 검색을 한 번씩 해서 그 거래일의 원인을 찾아라.`;
}

/** 모델 응답 → { id: reason }. 요청하지 않은 id와 빈 문장은 버린다 */
export function toReasonMap(items, movers) {
  const ids = new Set(movers.map((c) => c.id));
  const out = {};
  for (const it of Array.isArray(items) ? items : []) {
    const reason = typeof it?.reason === "string" ? it.reason.trim() : "";
    if (ids.has(it?.id) && reason) out[it.id] = reason;
  }
  return out;
}

/**
 * { reasons: { "KR:005930": "…" }, asOf, generatedAt }. 움직인 종목이 없으면 Gemini를 부르지 않는다.
 * 캐시 키에 움직인 종목 구성을 넣어, 새 종목이 기준을 넘으면 다시 만든다.
 */
export async function getMoverReasons(watchlist, { config = geminiConfig(), now = new Date(), fetchImpl } = {}) {
  const data = await plainData(watchlist, PLAIN_SECTIONS);
  const movers = pickMovers(data);
  if (!movers.length) return { reasons: {}, asOf: data.asOf, generatedAt: null };
  const ids = hash(movers.map((c) => c.id).sort().join(","), 12);
  const run = (search) => {
    const system = search ? SEARCH_SYSTEM_PROMPT : SYSTEM_PROMPT;
    const key = `why:${config.model}:${search ? "news" : "data"}:${hash(system, 8)}:${ids}`;
    return cached(key, briefingTtl(now), async () => {
      let searches = 0;
      const items = await geminiGenerate(moversPrompt(plainText(data), movers, { search, asOf: data.asOf }), {
        apiKey: search ? config.searchApiKey : config.apiKey,
        model: config.model,
        system,
        search,
        onMeta: (m) => (searches = m?.webSearchQueries?.length || 0),
        // 검색 그라운딩과 responseSchema를 함께 쓰지 않는다: 프롬프트로 JSON을 요구하고 코드 블록까지 읽는다
        ...(search ? { json: true } : { schema: REASONS_SCHEMA }),
        fetchImpl,
      });
      return { reasons: toReasonMap(items, movers), source: search ? "news" : "data", searches, asOf: data.asOf, generatedAt: new Date().toISOString() };
    });
  };
  if (!config.searchApiKey) return run(false);
  try {
    return await run(true);
  } catch (e) {
    // 유료 키 문제(크레딧 소진 402 등)면 무료 키로 시세·수급만 써서라도 보여준다
    if (!config.apiKey) throw e;
    console.warn("[movers] 검색 모드 실패, 시세·수급 모드로:", e?.message || e);
    Sentry.captureException(e, { level: "warning", tags: { area: "movers", op: "search-fallback" } });
    return run(false);
  }
}
