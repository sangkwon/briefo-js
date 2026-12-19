// AI 시황 브리핑 (#31, #40)
// /api/plain과 같은 평문 시세를 Gemini에 넣어 대화체 브리핑(주제별 짧은 단락 3~4개)을 만든다.
// 시간대별로 2가지 모드(#40): 한국 브리핑(kr) / 미국 브리핑(us).
// Gemini 호출은 lib/gemini.js.
// 생성 결과는 Runtime Cache(cached)에 넣어 장중 30분, 장외 3시간에 한 번만 만든다 → 무료 한도 안.
import { createHash } from "node:crypto";
import { cached } from "./cache";
import { krActive, plainData } from "./market";
import { plainText } from "./format";
import { PLAIN_SECTIONS } from "./plain";
import { geminiConfig, geminiGenerate } from "./gemini";
import { krOpenDay, loadKrCalendar, usMarketHoliday } from "./holidays";

const MIN = 60 * 1000;
export const BRIEFING_OPEN_TTL = 30 * MIN;
export const BRIEFING_IDLE_TTL = 3 * 60 * MIN;

/** 그 타임존의 { ymd, min(자정부터 분), weekend } */
function zoned(now, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return {
    ymd: `${p.year}${p.month}${p.day}`,
    min: Number(p.hour) * 60 + Number(p.minute),
    weekend: p.weekday === "Sat" || p.weekday === "Sun",
  };
}

const KR_OPEN = 9 * 60; // KST 09:00
const KR_CLOSE = 15 * 60 + 30; // KST 15:30
const US_OPEN = 9 * 60 + 30; // ET 09:30
const US_CLOSE = 16 * 60; // ET 16:00

/** 미국 정규장(NYSE 휴장일이 아닌 평일 ET 09:30~16:00). 서머타임은 America/New_York 타임존이 반영한다 */
export function usRegular(now = new Date()) {
  const et = zoned(now, "America/New_York");
  return !et.weekend && !usMarketHoliday(et.ymd) && et.min >= US_OPEN && et.min < US_CLOSE;
}

/**
 * 브리핑 모드 (#40). 국내 휴장일(#48)은 KIS 휴장일 조회로 안다(getBriefing이 먼저 불러 둔다).
 * - "kr" 한국 브리핑: 국내 개장일 KST 09:00 ~ 같은 날 미국 정규장 개장(ET 09:30) 전
 * - "us" 미국 브리핑: 그 밖 전부(미국 장중·마감 후, 주말·국내 휴장일, 한국 개장 전 아침)
 */
export function briefingMode(now = new Date()) {
  const kst = zoned(now, "Asia/Seoul");
  if (!krOpenDay(kst.ymd, kst.weekend) || kst.min < KR_OPEN) return "us";
  // ET는 KST보다 늦으므로 ET 날짜가 KST 날짜와 같아지고 09:30을 넘기면 그날 미국장이 열린 것
  const et = zoned(now, "America/New_York");
  return et.ymd === kst.ymd && et.min >= US_OPEN ? "us" : "kr";
}

export const BRIEFING_LABELS = { kr: "한국 브리핑", us: "미국 브리핑" };

/** 프롬프트에 넣을 장 상태. 캐시 키에도 넣어 장중에 만든 글이 마감 뒤에 남지 않게 한다 */
export function briefingSession(mode, now = new Date()) {
  if (mode === "us") return usRegular(now) ? "미국 정규장 장중" : "미국 정규장 마감 후(가장 최근 거래일 마감 기준)";
  const kst = zoned(now, "Asia/Seoul");
  return kst.min < KR_CLOSE ? "국내 정규장 장중" : "국내 정규장 마감 후(오늘 마감 기준)";
}

/** 국내 시세가 움직이는 시간(개장일 08:30~18:10 KST)이나 미국 정규장 중에는 30분, 그 밖에는 3시간 */
export const briefingTtl = (now = new Date()) =>
  krActive(now) || usRegular(now) ? BRIEFING_OPEN_TTL : BRIEFING_IDLE_TTL;

/** "13시 05분 기준(한국투자증권)" */
export function briefingHeader(asOf) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(asOf))
      .map((x) => [x.type, x.value]),
  );
  return `${p.hour}시 ${p.minute}분 기준(한국투자증권)`;
}

const COMMON_HEAD = `너는 개인 투자자 대시보드의 시황 브리핑 작성자다.
주어진 시세 데이터만 근거로, 한국어 대화체(~요) 브리핑(전체 5~7문장, 450자 안팎)을 쓴다.
규칙:
- 첫머리는 반드시 지정된 머리말로 시작하고, 줄을 바꾸지 않고 바로 첫 단락을 이어 쓴다.`;

const COMMON_TAIL = `- 데이터에 없는 뉴스·원인·전망은 지어내지 않는다. 해석은 수급과 등락으로 추론 가능한 범위로만, "~로 보여요"처럼 단정하지 않는다.
- 투자 권유나 매수·매도 의견은 쓰지 않는다.
- 마크다운, 목록, 번호, 이모지 없이 평문 단락만 출력한다.`;

export const SYSTEM_PROMPTS = {
  kr: `${COMMON_HEAD}
- 주제별로 짧은 단락 3~4개로 나누고, 단락 사이는 빈 줄 하나로 구분한다. 순서: ①코스피·코스닥 지수 값과 등락률, 장중 흐름(고가·저가) ②업종·관심종목 해석(크게 움직인 종목 위주) ③외국인·기관 수급(억원) ④(필요하면) 해외 지수·환율 등 지표. 한 단락은 1~2문장.
- 장 상태가 국내 정규장 마감 후이면 오늘 마감 기준이라고 밝힌다.
${COMMON_TAIL}`,
  us: `${COMMON_HEAD}
- 주제별로 짧은 단락 3~4개로 나누고, 단락 사이는 빈 줄 하나로 구분한다. 순서: ①미국 지수(S&P500·나스닥·다우·필라델피아 반도체 등 데이터에 있는 것) 값과 등락률 ②미국 관심종목 해석(크게 움직인 종목 위주) ③환율·금리·유가 등 지표 ④국내장에 줄 수 있는 시사점 한 문장("~일 수 있어요"처럼, 단정하지 않는다). 한 단락은 1~2문장.
- 장 상태가 장중이면 장중 흐름이라고, 마감 후이면 마감 기준이라고 밝힌다.
${COMMON_TAIL}`,
};

const PROMPT_HASHES = Object.fromEntries(
  Object.entries(SYSTEM_PROMPTS).map(([m, s]) => [m, createHash("sha1").update(s).digest("hex").slice(0, 8)]),
);

/** 사용자 프롬프트: 머리말, 장 상태, 시세 데이터 */
export function briefingPrompt(plain, header, session) {
  const state = session ? `장 상태: ${session}\n` : "";
  return `머리말: ${header}\n${state}\n아래는 시세 데이터다 (파이프 구분, AS_OF는 한국 시각).\n\n${plain}`;
}

/** 관심종목 구성이 같으면 같은 캐시를 쓴다 */
export function watchlistKey(watchlist) {
  const ids = watchlist.map((w) => `${w.market}:${w.symbol}`).join(",");
  return createHash("sha1").update(ids).digest("hex").slice(0, 12);
}

/** 캐시 키. 모드·장 상태·모드별 프롬프트 해시가 바뀌면 새로 만든다 */
export function briefingKey(model, mode, session, watchlist) {
  const s = createHash("sha1").update(session).digest("hex").slice(0, 6);
  return `brief:${model}:${mode}:${PROMPT_HASHES[mode]}:${s}:${watchlistKey(watchlist)}`;
}

/**
 * 브리핑 { mode, label, text, asOf, model, generatedAt }. 캐시가 신선하면 Gemini를 부르지 않는다.
 * 생성이 실패하면 직전 값에 stale: true를 붙여 돌려준다(cached의 동작).
 */
export async function getBriefing(watchlist, { config = geminiConfig(), now = new Date(), fetchImpl } = {}) {
  await loadKrCalendar(now);
  const mode = briefingMode(now);
  const session = briefingSession(mode, now);
  const key = briefingKey(config.model, mode, session, watchlist);
  return cached(key, briefingTtl(now), async () => {
    const data = await plainData(watchlist, PLAIN_SECTIONS);
    const header = briefingHeader(data.asOf);
    const text = await geminiGenerate(briefingPrompt(plainText(data), header, session), {
      ...config,
      system: SYSTEM_PROMPTS[mode],
      fetchImpl,
    });
    return {
      mode,
      label: BRIEFING_LABELS[mode],
      text,
      asOf: data.asOf,
      model: config.model,
      generatedAt: new Date().toISOString(),
    };
  });
}
