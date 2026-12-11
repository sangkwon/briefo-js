// 대시보드 자동 갱신 주기. 장중(카드 중 하나라도 OPEN)이면 짧게, 장외면 길게.
// 서버 캐시 TTL(시세 60초)보다 짧게 부르지 않아 KIS 호출이 늘지 않는다.
export const OPEN_REFRESH_MS = 60 * 1000;
export const IDLE_REFRESH_MS = 10 * 60 * 1000;
/** 탭이 다시 보일 때, 마지막 갱신 후 이만큼 지났으면 바로 갱신한다 */
export const STALE_ON_VISIBLE_MS = 60 * 1000;

const CARD_SECTIONS = ["krIndexes", "krStocks", "usIndexes", "usStocks", "macros"];

/** /api/quotes 응답을 보고 다음 갱신까지 기다릴 시간(ms) */
export function refreshDelayMs(data) {
  const open = CARD_SECTIONS.some((k) => Array.isArray(data?.[k]) && data[k].some((c) => c?.state === "OPEN"));
  return open ? OPEN_REFRESH_MS : IDLE_REFRESH_MS;
}

/**
 * 탭이 다시 보일 때 할 일. 바로 갱신할지, 아니면 남은 시간 뒤에 갱신할지.
 * lastAt: 마지막 갱신 시각(ms, 없으면 0), delayMs: 직전 응답으로 정한 주기
 */
export function onVisible(lastAt, delayMs, now = Date.now()) {
  const elapsed = now - lastAt;
  if (!lastAt || elapsed >= STALE_ON_VISIBLE_MS) return { now: true, waitMs: 0 };
  return { now: false, waitMs: Math.max(0, delayMs - elapsed) };
}
