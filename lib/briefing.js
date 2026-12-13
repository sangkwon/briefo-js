// AI 시황 브리핑 (#31)
// /api/plain과 같은 평문 시세를 Gemini에 넣어 대화체 브리핑(주제별 짧은 단락 3~4개)을 만든다.
// Gemini API(REST)를 서버에서 직접 부른다. 키는 GEMINI_API_KEY (Google AI Studio 발급), 모델은 GEMINI_MODEL.
// 생성 결과는 Runtime Cache(cached)에 넣어 장중 30분, 장외 3시간에 한 번만 만든다 → 무료 한도 안.
import { createHash } from "node:crypto";
import { cached } from "./cache";
import { krActive, plainData } from "./market";
import { plainText } from "./format";
import { PLAIN_SECTIONS } from "./plain";

const MIN = 60 * 1000;
export const BRIEFING_OPEN_TTL = 30 * MIN;
export const BRIEFING_IDLE_TTL = 3 * 60 * MIN;
// flash는 무료 티어에서 503(수요 과다)·지연이 잦아 lite를 기본으로 (2026-12 확인)
export const DEFAULT_MODEL = "gemini-flash-lite-latest";
const API = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 40 * 1000;

/** 국내 시세가 움직이는 시간(평일 08:30~18:10 KST)에는 30분, 그 밖에는 3시간 */
export const briefingTtl = (now = new Date()) => (krActive(now) ? BRIEFING_OPEN_TTL : BRIEFING_IDLE_TTL);

export const geminiConfig = (env = process.env) => ({
  apiKey: env.GEMINI_API_KEY || null,
  model: env.GEMINI_MODEL || DEFAULT_MODEL,
});

/** "13시 05분 기준(한국투자증권)" */
export function briefingHeader(asOf) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(asOf))
      .map((x) => [x.type, x.value]),
  );
  return `${p.hour}시 ${p.minute}분 기준(한국투자증권)`;
}

export const SYSTEM_PROMPT = `너는 개인 투자자 대시보드의 시황 브리핑 작성자다.
주어진 시세 데이터만 근거로, 한국어 대화체(~요) 브리핑(전체 5~7문장, 450자 안팎)을 쓴다.
규칙:
- 첫머리는 반드시 지정된 머리말로 시작하고, 줄을 바꾸지 않고 바로 첫 단락을 이어 쓴다.
- 주제별로 짧은 단락 3~4개로 나누고, 단락 사이는 빈 줄 하나로 구분한다. 순서: ①코스피·코스닥 지수 값과 등락률, 장중 흐름(고가·저가) ②업종·관심종목 해석(크게 움직인 종목 위주) ③외국인·기관 수급(억원) ④(필요하면) 해외 지수·환율 등 지표. 한 단락은 1~2문장.
- 국내장이 열리기 전이거나 끝났으면 그 사실을 밝히고, 미국 지수·관심종목과 환율 등 지표를 함께 짚는다.
- 데이터에 없는 뉴스·원인·전망은 지어내지 않는다. 해석은 수급과 등락으로 추론 가능한 범위로만, "~로 보여요"처럼 단정하지 않는다.
- 투자 권유나 매수·매도 의견은 쓰지 않는다.
- 마크다운, 목록, 번호, 이모지 없이 평문 단락만 출력한다.`;

const PROMPT_HASH = createHash("sha1").update(SYSTEM_PROMPT).digest("hex").slice(0, 8);

export function briefingPrompt(plain, header) {
  return `머리말: ${header}\n\n아래는 시세 데이터다 (파이프 구분, AS_OF는 한국 시각).\n\n${plain}`;
}

/** Gemini generateContent 호출 → 본문 텍스트 */
export async function geminiGenerate(prompt, { apiKey, model, system, fetchImpl = fetch, timeoutMs = TIMEOUT_MS }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY가 없습니다");
  const res = await fetchImpl(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`Gemini ${res.status}: ${json?.error?.message || res.statusText || "요청 실패"}`);
  }
  const cand = json?.candidates?.[0];
  const text = (cand?.content?.parts || [])
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) {
    const why = json?.promptFeedback?.blockReason || cand?.finishReason || "빈 응답";
    throw new Error(`Gemini 응답 없음 (${why})`);
  }
  return text;
}

/** 관심종목 구성이 같으면 같은 캐시를 쓴다 */
export function watchlistKey(watchlist) {
  const ids = watchlist.map((w) => `${w.market}:${w.symbol}`).join(",");
  return createHash("sha1").update(ids).digest("hex").slice(0, 12);
}

/**
 * 브리핑 { text, asOf, model, generatedAt }. 캐시가 신선하면 Gemini를 부르지 않는다.
 * 생성이 실패하면 직전 값에 stale: true를 붙여 돌려준다(cached의 동작).
 */
export async function getBriefing(watchlist, { config = geminiConfig(), now = new Date(), fetchImpl } = {}) {
  // 프롬프트가 바뀌면 이전 문체의 캐시를 쓰지 않도록 키에 프롬프트 해시를 넣는다
  const key = `brief:${config.model}:${PROMPT_HASH}:${watchlistKey(watchlist)}`;
  return cached(key, briefingTtl(now), async () => {
    const data = await plainData(watchlist, PLAIN_SECTIONS);
    const header = briefingHeader(data.asOf);
    const text = await geminiGenerate(briefingPrompt(plainText(data), header), {
      ...config,
      system: SYSTEM_PROMPT,
      fetchImpl,
    });
    return { text, asOf: data.asOf, model: config.model, generatedAt: new Date().toISOString() };
  });
}
