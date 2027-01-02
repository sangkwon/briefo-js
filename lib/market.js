// 대시보드/API가 쓰는 시세 카드 조립. 항목별 캐시는 사용자와 무관하게 공유된다.
import "./kis/token-store";
import { cached } from "./cache";
import * as kis from "./kis/quotes";
import { yahooDaily } from "./yahoo";
import { atRegularClose, noTradesToday } from "./kis/parse";
import { krOpenDay, loadKrCalendar, usCloseTime, usMarketHoliday } from "./holidays";
import {
  KR_INDEXES,
  US_INDEXES,
  MACROS,
  naverUrl,
  naverKrIndexUrl,
  naverWorldIndexUrl,
  naverMarketIndexUrl,
  naverUsStockUrl,
} from "./catalog";

const SEC = 1000;
const TTL = {
  quote: 60 * SEC,
  intraday: 180 * SEC,
  investors: 300 * SEC,
  daily: 300 * SEC,
};

const errorMessage = (e) => (e && e.message ? e.message : String(e));

function kstParts(now = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}${p.month}${p.day}`, hm: `${p.hour}${p.minute}`, weekday: p.weekday };
}

/** 국내장 상태: 평일 09:00~15:30 이고 분봉 세션이 오늘이면 OPEN */
export function krState(sessionDate, now = new Date()) {
  if (!sessionDate) return "NODATA";
  const { ymd, hm, weekday } = kstParts(now);
  const weekend = weekday === "Sat" || weekday === "Sun";
  return !weekend && sessionDate === ymd && hm >= "0900" && hm <= "1530" ? "OPEN" : "CLOSED";
}

/**
 * 국내 시세가 움직이는 시간: 개장일 08:30~18:10 KST (장 전 동시호가, 정규장, 시간외, 투자자 잠정·확정 집계까지).
 * 개장일은 KIS 휴장일 조회(loadKrCalendar)로 알고, 모르면 평일로 본다 (#48)
 */
export function krActive(now = new Date()) {
  const { ymd, hm, weekday } = kstParts(now);
  return krOpenDay(ymd, weekday === "Sat" || weekday === "Sun") && hm >= "0830" && hm < "1810";
}

/**
 * 현재가 대신 정규장 종가를 보여줄 때인지. 정규장이 끝난 뒤부터 다음 개장 전까지, 그리고 휴장일.
 * session: 분봉의 거래일, lastBar: 받은 마지막 정규장 봉(HHMMSS)
 */
export function showRegularClose(session, lastBar, now = new Date()) {
  if (!session || !lastBar) return false;
  const { ymd, hm, weekday } = kstParts(now);
  const openDay = krOpenDay(ymd, weekday === "Sat" || weekday === "Sun");
  if (!openDay || hm < "0900") return session < ymd;
  if (hm <= "1530" || session !== ymd) return false;
  // 15:30 봉이 아직 캐시에 없으면 애프터마켓(16:00~) 전까지는 현재가가 곧 종가다
  return lastBar >= "153000" || hm >= "1600";
}

/** 국내 키가 그 시간 밖에서 쓰는 캐시 신선도. Runtime Cache 쓰기 횟수를 줄인다(#17) */
export const KR_IDLE_TTL = 30 * 60 * SEC;

/** 국내 시세 키의 캐시 TTL: 장 시간 안에서는 base, 밖에서는 최소 30분 */
export function krTtl(base, now = new Date()) {
  return krActive(now) ? base : Math.max(base, KR_IDLE_TTL);
}

/** 뉴욕 시각 { ymd, min(자정부터 분), weekend } */
function etParts(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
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

/** 미국 정규장(NYSE 휴장일이 아닌 평일 ET 09:30~16:00, 조기 폐장일은 13:00까지). 서머타임은 America/New_York 타임존이 반영한다 */
export function usRegular(now = new Date()) {
  const et = etParts(now);
  const [h, m] = usCloseTime(et.ymd).split(":").map(Number);
  return !et.weekend && !usMarketHoliday(et.ymd) && et.min >= 9 * 60 + 30 && et.min < h * 60 + m;
}

/** 해외 분봉이 이만큼 안에 있어야 장중으로 본다 (표에 없는 조기 폐장·임시 휴장과 거래 정지를 걸러낸다) */
const US_FRESH_MS = 30 * 60 * SEC;

/**
 * 해외: 미국 정규장 시간이고 마지막 분봉이 30분 이내면 OPEN.
 * KIS 해외 분봉은 주간거래(KST 10:00~)·프리·애프터마켓까지 오므로 분봉 신선도만으로는 장중을 판단할 수 없다.
 */
export function usState(series, now = Date.now()) {
  const last = series?.at(-1);
  if (!last) return "NODATA";
  return usRegular(new Date(now)) && now - last.t < US_FRESH_MS ? "OPEN" : "CLOSED";
}

// ---- 개별 카드 ----------------------------------------------------------------

export async function krIndexCard(item, { investors = true } = {}) {
  await loadKrCalendar();
  const base = { id: item.id, section: "KR_INDEX", name: item.name, symbol: item.code, link: naverKrIndexUrl(item.naver) };
  try {
    const [quote, series, inv] = await Promise.all([
      cached(`kr-idx-q:${item.code}`, krTtl(TTL.quote), () => kis.domesticIndexQuote(item.code)),
      cached(`kr-idx-i:${item.code}`, krTtl(TTL.intraday), () => kis.domesticIndexIntraday(item.code)).catch(() => []),
      investors
        ? cached(`kr-idx-inv:${item.code}`, krTtl(TTL.investors), () => kis.marketInvestors(item.code, item.market)).catch(() => null)
        : null,
    ]);
    // 장 시작 전에는 KIS가 오늘 날짜로 등락 0을 준다 → 직전 거래일 일별 시세로 대신
    if (noTradesToday(quote) || !series.length) {
      const last = await cached(`kr-idx-d:${item.code}`, krTtl(TTL.daily), () => kis.domesticIndexLastSession(item.code)).catch(() => null);
      if (last && noTradesToday(quote)) {
        return { ...base, ...last.quote, series: last.series, seriesKind: "daily", investors: inv, state: "CLOSED", sessionDate: last.date, source: "kis" };
      }
      if (last && !series.length) {
        return { ...base, ...quote, series: last.series, seriesKind: "daily", investors: inv, state: "CLOSED", source: "kis" };
      }
    }
    const sessionDate = series.length ? kstParts(new Date(series.at(-1).t)).ymd : null;
    return { ...base, ...quote, series, seriesKind: "intraday", investors: inv, state: krState(sessionDate), source: "kis" };
  } catch (e) {
    return { ...base, error: errorMessage(e) };
  }
}

export async function krStockCard(item, { investors = true } = {}) {
  await loadKrCalendar();
  const base = { id: `KR:${item.symbol}`, section: "KR_STOCK", name: item.name, symbol: item.symbol, link: naverUrl(item.symbol) };
  try {
    const [quote, intraday, inv] = await Promise.all([
      cached(`kr-q:${item.symbol}`, krTtl(TTL.quote), () => kis.domesticStockQuote(item.symbol)),
      cached(`kr-i:${item.symbol}`, krTtl(TTL.intraday), () => kis.domesticStockIntraday(item.symbol)).catch(() => ({ series: [] })),
      investors
        ? cached(`kr-inv:${item.symbol}`, krTtl(TTL.investors), () => kis.stockInvestors(item.symbol)).catch(() => null)
        : null,
    ]);
    let shown = quote;
    let sessionDate;
    if (noTradesToday(quote)) {
      const last = await cached(`kr-d:${item.symbol}`, krTtl(TTL.daily), () => kis.domesticStockLastSession(item.symbol)).catch(() => null);
      if (last) {
        shown = last.quote;
        sessionDate = last.date;
      }
    } else if (showRegularClose(intraday.session, intraday.regular?.lastBar)) {
      shown = atRegularClose(quote, intraday.regular);
      sessionDate = intraday.session;
    }
    return {
      ...base,
      ...shown,
      sessionDate,
      series: intraday.series,
      seriesKind: "intraday",
      investors: inv,
      state: krState(intraday.session),
      source: "kis",
    };
  } catch (e) {
    return { ...base, error: errorMessage(e) };
  }
}

/** 마지막 점의 뉴욕 날짜에서 hh:mm(뉴욕, 서머타임 반영) epoch ms. 그래프 범위 (첫 점, 마지막 점] 밖이면 null */
function nyTimeInRange(series, hm) {
  if (!series?.length) return null;
  const first = series[0].t;
  const last = series.at(-1).t;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(last))
      .map((p) => [p.type, p.value]),
  );
  const offset = parts.timeZoneName === "GMT" ? "+00:00" : parts.timeZoneName.replace("GMT", "");
  const t = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${hm}:00${offset}`);
  return Number.isFinite(t) && t > first && t <= last ? t : null;
}

/** 미국 정규장 시작(09:30 ET) */
export const usRegularOpen = (series) => nyTimeInRange(series, "09:30");
/** 미국 정규장 마감(16:00 ET, 조기 폐장일은 13:00) */
export const usRegularClose = (series) =>
  series?.length ? nyTimeInRange(series, usCloseTime(etParts(new Date(series.at(-1).t)).ymd)) : null;
/** 그래프 세로선: 범위 안에 있는 정규장 시작·마감 */
export const usSessionMarks = (series) => [usRegularOpen(series), usRegularClose(series)].filter((t) => t !== null);

export async function usStockCard(item) {
  const base = { id: `US:${item.symbol}`, section: "US_STOCK", name: item.name || item.symbol, symbol: item.symbol, link: naverUsStockUrl(item.symbol, item.exchange) };
  try {
    const quote = await cached(`us-q:${item.symbol}`, TTL.quote, () => kis.overseasStockQuote(item.symbol, item.exchange));
    const series = await cached(`us-i:${item.symbol}`, TTL.intraday, () =>
      kis.overseasStockIntraday(item.symbol, quote.exchange),
    ).catch(() => []);
    return { ...base, ...quote, link: naverUsStockUrl(item.symbol, quote.exchange), series, marks: usSessionMarks(series), seriesKind: "intraday", state: usState(series), source: "kis" };
  } catch (e) {
    return { ...base, error: errorMessage(e) };
  }
}

/** 해외지수·매크로 카드 링크 (네이버페이 증권) */
export const dailyLink = (item, section) =>
  section === "MACRO" ? naverMarketIndexUrl(item.naver) : naverWorldIndexUrl(item.naver);

/** 해외지수·매크로: KIS 기간별시세 → 실패 시 야후 */
async function dailyCard(item, section) {
  const base = { id: item.id, section, name: item.name, symbol: item.yahoo, unit: item.unit, digits: item.digits, link: dailyLink(item, section) };
  const errors = [];
  if (item.kis) {
    try {
      const r = await cached(`kis-d:${item.kis.join(":")}`, TTL.daily, () => kis.overseasIndexDaily(...item.kis));
      return { ...base, ...r.quote, series: r.series, seriesKind: "daily", source: "kis", stale: r.stale };
    } catch (e) {
      errors.push(`KIS: ${errorMessage(e)}`);
    }
  }
  if (item.yahoo) {
    try {
      const r = await cached(`yh-d:${item.yahoo}`, TTL.daily, () => yahooDaily(item.yahoo));
      return { ...base, ...r.quote, series: r.series, seriesKind: "daily", source: "yahoo", stale: r.stale };
    } catch (e) {
      errors.push(`Yahoo: ${errorMessage(e)}`);
    }
  }
  return { ...base, error: errors.join(" / ") || "출처 없음" };
}

// ---- 묶음 -----------------------------------------------------------------------

export async function marketSections(opts) {
  const [krIndexes, usIndexes, macros] = await Promise.all([
    Promise.all(KR_INDEXES.map((i) => krIndexCard(i, opts))),
    Promise.all(US_INDEXES.map((i) => dailyCard(i, "US_INDEX"))),
    Promise.all(MACROS.map((i) => dailyCard(i, "MACRO"))),
  ]);
  return { krIndexes, usIndexes, macros };
}

/** watchlist: [{market:'KR'|'US', symbol, name, exchange?}] */
export async function watchlistSections(watchlist, opts) {
  const kr = watchlist.filter((w) => w.market === "KR");
  const us = watchlist.filter((w) => w.market === "US");
  const [krStocks, usStocks] = await Promise.all([
    Promise.all(kr.map((w) => krStockCard(w, opts))),
    Promise.all(us.map(usStockCard)),
  ]);
  return { krStocks, usStocks };
}

// ---- 투자자별 순매수 (외국인·기관·개인) ------------------------------------------

/** 오늘 행의 성격: 장중 누적 → 마감 후 잠정 → 확정 */
function flowBasis(date, { ymd, hm }) {
  if (date !== ymd) return "final";
  if (hm < "1530") return "intraday";
  return hm < "1800" ? "prelim" : "final";
}

/**
 * 시장(코스피·코스닥)과 국내 관심종목의 투자자별 순매수 추이. 금액 단위 백만원, 최신순.
 * 종목은 장중에 KIS 일별 자료가 비어 있으므로 외국인·기관 가집계(수량×현재가)로 오늘 값을 추정한다.
 */
export async function investorFlows(watchlist, now = new Date()) {
  await loadKrCalendar(now);
  const k = kstParts(now);
  const markets = await Promise.all(
    KR_INDEXES.map(async (m) => {
      const base = { kind: "MARKET", name: m.name, symbol: m.market };
      try {
        const rows = await cached(`flow-m:${m.code}`, krTtl(TTL.investors), () => kis.marketInvestorDaily(m.code, m.market));
        return { ...base, rows: rows.map((r) => ({ ...r, basis: flowBasis(r.date, k) })) };
      } catch (e) {
        return { ...base, error: errorMessage(e) };
      }
    }),
  );
  // 오늘 장이 섰는지: 시장 집계에 오늘 행이 있으면 (휴장일·장 전에는 없음)
  const sessionToday = markets.some((m) => m.rows?.[0]?.date === k.ymd);

  const stocks = await Promise.all(
    watchlist
      .filter((w) => w.market === "KR")
      .map(async (w) => {
        const base = { kind: "STOCK", name: w.name, symbol: w.symbol };
        try {
          const daily = await cached(`flow-s:${w.symbol}`, krTtl(TTL.investors), () => kis.stockInvestorDaily(w.symbol));
          const rows = daily.map((r) => ({ ...r, basis: flowBasis(r.date, k) }));
          if (sessionToday && k.hm >= "0930" && rows[0]?.date !== k.ymd) {
            const [est, quote] = await Promise.all([
              cached(`flow-e:${w.symbol}`, krTtl(TTL.quote * 2), () => kis.stockInvestorEstimate(w.symbol)).catch(() => null),
              cached(`kr-q:${w.symbol}`, krTtl(TTL.quote), () => kis.domesticStockQuote(w.symbol)).catch(() => null),
            ]);
            if (est && quote?.price) {
              const toMillions = (qty) => (qty === null ? null : (qty * quote.price) / 1e6);
              rows.unshift({
                date: k.ymd,
                basis: `est@${est.asOf || est.slot}`,
                foreign: toMillions(est.foreignQty),
                institution: toMillions(est.institutionQty),
                individual: null,
              });
            }
          }
          return { ...base, rows };
        } catch (e) {
          return { ...base, error: errorMessage(e) };
        }
      }),
  );
  return { markets, stocks };
}

export async function allSections(watchlist, opts) {
  const [m, w] = await Promise.all([marketSections(opts), watchlistSections(watchlist, opts)]);
  return { asOf: new Date().toISOString(), ...m, ...w };
}

const WIDGET_US_INDEXES = US_INDEXES.filter((i) => i.id === "SPX" || i.id === "NDX");

/** 안드로이드 위젯용 (#82): 코스피·S&P 500·나스닥 100과 관심종목 */
export async function widgetSections(watchlist) {
  const opts = { investors: false };
  const [kospi, usIndexes, { krStocks, usStocks }] = await Promise.all([
    krIndexCard(KR_INDEXES.find((i) => i.id === "KOSPI"), opts),
    Promise.all(WIDGET_US_INDEXES.map((i) => dailyCard(i, "US_INDEX"))),
    watchlistSections(watchlist, opts),
  ]);
  return { asOf: new Date().toISOString(), indexes: [kospi, ...usIndexes], stocks: [...krStocks, ...usStocks] };
}

/**
 * /api/plain 용: 요청한 섹션만 조회한다. sections는 PLAIN_SECTIONS의 부분집합.
 * 평문에는 카드별 투자자 수급이 나오지 않으므로 항상 생략하고, FLOW일 때만 순매수 추이를 조회한다.
 */
export async function plainData(watchlist, sections) {
  const want = (s) => sections.includes(s);
  const none = async () => undefined;
  const opts = { investors: false };
  const kr = watchlist.filter((w) => w.market === "KR");
  const us = watchlist.filter((w) => w.market === "US");
  const [krIndexes, usIndexes, macros, krStocks, usStocks, flows] = await Promise.all([
    want("KR_INDEX") ? Promise.all(KR_INDEXES.map((i) => krIndexCard(i, opts))) : none(),
    want("US_INDEX") ? Promise.all(US_INDEXES.map((i) => dailyCard(i, "US_INDEX"))) : none(),
    want("MACRO") ? Promise.all(MACROS.map((i) => dailyCard(i, "MACRO"))) : none(),
    want("KR_STOCK") ? Promise.all(kr.map((w) => krStockCard(w, opts))) : none(),
    want("US_STOCK") ? Promise.all(us.map(usStockCard)) : none(),
    want("FLOW") ? investorFlows(watchlist) : none(),
  ]);
  return { asOf: new Date().toISOString(), krIndexes, krStocks, usIndexes, usStocks, macros, flows };
}
