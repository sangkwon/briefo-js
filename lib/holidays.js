// 휴장일 판단 (#48)
// - 국내: KIS 국내휴장일조회(CTCA0903R)의 개장일 여부(opnd_yn). KIS가 하루 1회 정도만 호출해 달라고 하므로
//   기준일부터 받은 날짜들을 인스턴스 메모리에 두고, Runtime Cache로 인스턴스끼리 12시간 공유한다.
//   조회가 실패하면 평일이면 개장으로 본다(예전 동작).
// - 미국: KIS에 같은 API가 없어 NYSE 휴장 규칙으로 계산한다. 조기 폐장과 임시 휴장은 아래 표에 직접 적는다(#67).
import { cached } from "./cache";
import * as kis from "./kis/quotes";

const MIN = 60 * 1000;
const KR_CALENDAR_TTL = 12 * 60 * MIN;
const KR_RETRY_MS = 10 * MIN; // 실패 후 다시 시도하기까지
const KR_MEMO_MAX = 400;

const pad = (n) => String(n).padStart(2, "0");
const ymdOf = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));

export const kstYmd = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now)
    .replace(/-/g, "");

// ---- 미국 (NYSE) ----------------------------------------------------------------

/** m월 n번째 wd요일(0=일)의 날짜 */
function nthWeekday(y, m, wd, n) {
  const first = utc(y, m, 1).getUTCDay();
  return utc(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7);
}

/** m월 마지막 wd요일 */
function lastWeekday(y, m, wd) {
  const last = utc(y, m + 1, 0);
  return utc(y, m, last.getUTCDate() - ((last.getUTCDay() - wd + 7) % 7));
}

/** 부활절(그레고리력, 익명 알고리즘) */
function easter(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(y, month, day);
}

/** 고정 날짜 휴일의 대체일: 토요일이면 금요일, 일요일이면 월요일 */
function observed(y, m, d) {
  const date = utc(y, m, d);
  const wd = date.getUTCDay();
  if (wd === 6) date.setUTCDate(d - 1);
  if (wd === 0) date.setUTCDate(d + 1);
  return date;
}

/**
 * 13:00 ET 조기 폐장일. NYSE가 3년치를 미리 공지하므로 새 연도가 나오면 여기에 추가한다.
 * https://www.nyse.com/markets/hours-calendars (2026~2028년 확인: 2026-12-24)
 */
const US_EARLY_CLOSES = new Set([
  "20261127", // 추수감사절 다음날
  "20261224", // 성탄 전날
  "20271126", // 추수감사절 다음날 (2027-12-24는 성탄 대체 휴장)
  "20280703", // 독립기념일 전날
  "20281124", // 추수감사절 다음날
]);

/** 규칙으로 계산할 수 없는 임시 휴장일(국장일, 재해 등). NYSE가 발표하면 여기에 추가한다 */
const US_SPECIAL_CLOSURES = new Set([
  "20250109", // 지미 카터 전 대통령 국가 애도일
]);

const usYears = new Map();

/** 그해 NYSE 휴장일 집합(YYYYMMDD) */
export function usHolidays(y) {
  if (usYears.has(y)) return usYears.get(y);
  const goodFriday = easter(y);
  goodFriday.setUTCDate(goodFriday.getUTCDate() - 2);
  const days = [
    // 새해: 일요일이면 월요일. 토요일이면 전날(전년 12/31)을 쉬지 않는다(NYSE 규칙)
    utc(y, 1, 1).getUTCDay() === 6 ? null : observed(y, 1, 1),
    nthWeekday(y, 1, 1, 3), // 마틴 루서 킹 데이: 1월 셋째 월
    nthWeekday(y, 2, 1, 3), // 대통령의 날: 2월 셋째 월
    goodFriday, // 성금요일
    lastWeekday(y, 5, 1), // 메모리얼 데이: 5월 마지막 월
    y >= 2022 ? observed(y, 6, 19) : null, // 준틴스
    observed(y, 7, 4), // 독립기념일
    nthWeekday(y, 9, 1, 1), // 노동절: 9월 첫째 월
    nthWeekday(y, 11, 4, 4), // 추수감사절: 11월 넷째 목
    observed(y, 12, 25), // 성탄절
  ];
  const set = new Set(days.filter(Boolean).map(ymdOf));
  usYears.set(y, set);
  return set;
}

/** 미국 현지 날짜(YYYYMMDD)가 NYSE 휴장일인지 */
export const usMarketHoliday = (ymd) => US_SPECIAL_CLOSURES.has(ymd) || usHolidays(Number(ymd.slice(0, 4))).has(ymd);

/** 그날 미국 주식 정규장이 끝나는 시각(ET "HH:MM") */
export const usCloseTime = (ymd) => (US_EARLY_CLOSES.has(ymd) ? "13:00" : "16:00");

// ---- 국내 (KIS) -----------------------------------------------------------------

const krDays = new Map(); // YYYYMMDD -> 개장 여부
let krLastFail = 0;

/** 국내 개장일인지. 휴장일 정보가 없으면 평일 여부로 판단한다 */
export function krOpenDay(ymd, weekend) {
  const v = krDays.get(ymd);
  return v === undefined ? !weekend : v;
}

/** [{ date, open }]을 기억한다 */
export function rememberKrDays(days) {
  for (const d of days || []) if (d?.date) krDays.set(d.date, Boolean(d.open));
  if (krDays.size > KR_MEMO_MAX) {
    const old = [...krDays.keys()].sort().slice(0, krDays.size - KR_MEMO_MAX);
    for (const k of old) krDays.delete(k);
  }
}

/**
 * 오늘(KST) 개장 여부를 아직 모르면 KIS 휴장일 조회로 채운다. 실패해도 던지지 않는다.
 * 이미 아는 날이면 호출하지 않으므로 요청마다 불러도 된다.
 */
export async function loadKrCalendar(now = new Date(), load = kis.domesticHolidays) {
  const ymd = kstYmd(now);
  if (krDays.has(ymd) || Date.now() - krLastFail < KR_RETRY_MS) return;
  try {
    rememberKrDays(await cached(`kr-hol:${ymd}`, KR_CALENDAR_TTL, () => load(ymd)));
  } catch (e) {
    krLastFail = Date.now();
    console.warn("[holidays] 국내 휴장일 조회 실패, 평일 기준으로 판단:", e && e.message ? e.message : e);
  }
}

/** 테스트용 */
export function __clearHolidays() {
  krDays.clear();
  krLastFail = 0;
}
