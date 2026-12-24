// KIS 시세 조회 (국내/해외 종목·지수·환율 등)
import { kisGet, KisError } from "./client";
import {
  parseDomesticStock,
  parseDomesticIndex,
  parseOverseasStock,
  parseOverseasIndex,
  parseDomesticMinuteBars,
  parseDomesticIndexBars,
  regularSessionSummary,
  parseOverseasMinuteBars,
  overseasNextKey,
  parseDailyBars,
  lastDomesticStockSession,
  lastDomesticIndexSession,
  parseHolidays,
  num,
} from "./parse";

const ymdKst = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(d)
    .replace(/-/g, "");

// ---- 국내 --------------------------------------------------------------------

/**
 * 국내휴장일조회(CTCA0903R): 기준일부터 날짜별 개장 여부 [{ date, open }].
 * KIS 원장 서비스와 연결돼 있어 하루 1회 정도만 호출해 달라고 한다 → lib/holidays.js에서 캐시한다.
 */
export async function domesticHolidays(baseYmd = ymdKst()) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/chk-holiday", "CTCA0903R", {
    BASS_DT: baseYmd,
    CTX_AREA_NK: "",
    CTX_AREA_FK: "",
  });
  return parseHolidays(body.output);
}

export async function domesticStockQuote(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-price", "FHKST01010100", {
    FID_COND_MRKT_DIV_CODE: "J",
    FID_INPUT_ISCD: code,
  });
  return parseDomesticStock(body.output || {});
}

/** 최근 30거래일 일별 시세 중 거래가 있었던 마지막 날 (장 시작 전 표시용) */
export async function domesticStockLastSession(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-daily-price", "FHKST01010400", {
    FID_COND_MRKT_DIV_CODE: "J",
    FID_INPUT_ISCD: code,
    FID_PERIOD_DIV_CODE: "D",
    FID_ORG_ADJ_PRC: "0",
  });
  return lastDomesticStockSession(body.output);
}

const REGULAR_OPEN = "090000";
const REGULAR_CLOSE = "153000";

/**
 * 당일(장 전·휴장일이면 직전 거래일) 정규장 1분봉. 최대 4번 이어서 받아 09:00까지 채운다.
 * 시각은 항상 15:30으로 묻는다: 장중이면 지금까지의 봉이 온다. 현재 시각을 넣으면 자정 이후에
 * KIS가 '직전 거래일의 그 시각 이전'으로 해석해 하루 더 이전 세션을 준다.
 */
export async function domesticStockIntraday(code) {
  let hour = REGULAR_CLOSE;
  let session = null;
  let name = null;
  const rows = [];
  for (let i = 0; i < 4; i++) {
    const page = await minuteBarPage(code, session || ymdKst(), hour);
    name = name || page.name;
    let list = page.rows;
    if (!list.length) break;
    if (!session) {
      session = list[0].stck_bsop_date;
      // 오늘 봉이 없으면 직전 거래일의 마지막 봉(애프터마켓 ~20:00)부터 온다 → 그날 15:30부터 다시 받는다
      if (list[0].stck_cntg_hour > REGULAR_CLOSE) {
        list = (await minuteBarPage(code, session, hour)).rows;
        if (!list.length) break;
      }
    }
    const same = list.filter((r) => r.stck_bsop_date === session);
    rows.push(...same);
    const earliest = same.at(-1)?.stck_cntg_hour;
    if (!earliest || earliest <= REGULAR_OPEN || same.length < list.length) break;
    hour = minusOneMinute(earliest);
  }
  return { name, session, series: dedupe(parseDomesticMinuteBars(rows, session)), regular: regularSessionSummary(rows, session) };
}

async function minuteBarPage(code, date, hour) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice", "FHKST03010230", {
    FID_COND_MRKT_DIV_CODE: "J",
    FID_INPUT_ISCD: code,
    FID_INPUT_HOUR_1: hour,
    FID_INPUT_DATE_1: date,
    FID_PW_DATA_INCU_YN: "Y",
    FID_FAKE_TICK_INCU_YN: "",
  });
  return { name: body.output1?.hts_kor_isnm || null, rows: (body.output2 || []).filter((r) => r.stck_bsop_date) };
}

function minusOneMinute(hms) {
  const h = Number(hms.slice(0, 2));
  const m = Number(hms.slice(2, 4));
  const total = h * 60 + m - 1;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}${String(total % 60).padStart(2, "0")}00`;
}

const dedupe = (pts) => pts.filter((p, i) => i === 0 || p.t !== pts[i - 1].t);

// 업종코드: 0001 코스피, 1001 코스닥, 2001 코스피200
export async function domesticIndexQuote(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-index-price", "FHPUP02100000", {
    FID_COND_MRKT_DIV_CODE: "U",
    FID_INPUT_ISCD: code,
  });
  return parseDomesticIndex(body.output || {});
}

/** 국내 지수 일별 시세: 거래가 있었던 마지막 날 + 최근 일봉 */
export async function domesticIndexLastSession(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-index-daily-price", "FHPUP02120000", {
    FID_PERIOD_DIV_CODE: "D",
    FID_COND_MRKT_DIV_CODE: "U",
    FID_INPUT_ISCD: code,
    FID_INPUT_DATE_1: ymdKst(),
  });
  return lastDomesticIndexSession(body.output2);
}

/**
 * 국내 지수 5분 간격 시간별 지수 (정규장, 마지막 거래일).
 * 응답에 날짜가 없고 자정 이후·휴장일에는 직전 거래일 값이 오므로, 날짜는 일별 시세의 마지막 거래일로 붙인다.
 */
export async function domesticIndexIntraday(code) {
  const [body, last] = await Promise.all([
    kisGet("/uapi/domestic-stock/v1/quotations/inquire-index-timeprice", "FHPUP02110200", {
      FID_INPUT_HOUR_1: "300",
      FID_INPUT_ISCD: code,
      FID_COND_MRKT_DIV_CODE: "U",
    }),
    domesticIndexLastSession(code),
  ]);
  const rows = Array.isArray(body.output) ? body.output : [];
  return last ? parseDomesticIndexBars(rows, last.date) : [];
}

/** 시장별 투자자 순매수 금액(백만원). KSP=코스피, KSQ=코스닥. 장중엔 확정치가 없어 직전 값이 올 수 있음 */
export async function marketInvestors(indexCode, marketCode, date = ymdKst()) {
  const body = await kisGet(
    "/uapi/domestic-stock/v1/quotations/inquire-investor-daily-by-market",
    "FHPTJ04040000",
    {
      FID_COND_MRKT_DIV_CODE: "U",
      FID_INPUT_ISCD: indexCode,
      FID_INPUT_DATE_1: date,
      FID_INPUT_ISCD_1: marketCode,
      FID_INPUT_DATE_2: date,
      FID_INPUT_ISCD_2: indexCode,
    },
  );
  const rows = Array.isArray(body.output) ? body.output : body.output ? [body.output] : [];
  const r = rows[0];
  if (!r) return null;
  return {
    date: r.stck_bsop_date,
    foreign: num(r.frgn_ntby_tr_pbmn),
    institution: num(r.orgn_ntby_tr_pbmn),
    individual: num(r.prsn_ntby_tr_pbmn),
  };
}

/** 종목별 투자자 순매수(최근 영업일 순). 금액 단위는 백만원 */
export async function stockInvestors(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-investor", "FHKST01010900", {
    FID_COND_MRKT_DIV_CODE: "J",
    FID_INPUT_ISCD: code,
  });
  const r = (body.output || []).find((x) => num(x.frgn_ntby_tr_pbmn) !== null);
  if (!r) return null;
  return {
    date: r.stck_bsop_date,
    foreign: num(r.frgn_ntby_tr_pbmn),
    institution: num(r.orgn_ntby_tr_pbmn),
    individual: num(r.prsn_ntby_tr_pbmn),
  };
}

/** 시장별 투자자 순매수 일별 추이(최신순). 오늘 행은 장중 누적치. 금액 단위 백만원 */
export async function marketInvestorDaily(indexCode, marketCode, days = 6, date = ymdKst()) {
  const body = await kisGet(
    "/uapi/domestic-stock/v1/quotations/inquire-investor-daily-by-market",
    "FHPTJ04040000",
    {
      FID_COND_MRKT_DIV_CODE: "U",
      FID_INPUT_ISCD: indexCode,
      FID_INPUT_DATE_1: date,
      FID_INPUT_ISCD_1: marketCode,
      FID_INPUT_DATE_2: date,
      FID_INPUT_ISCD_2: indexCode,
    },
  );
  return investorRows(body.output).slice(0, days);
}

/** 종목별 투자자 순매수 일별 추이(최신순). 장중에는 KIS가 오늘 행을 비워 두므로 확정된 날만 온다. 금액 단위 백만원 */
export async function stockInvestorDaily(code, days = 5) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-investor", "FHKST01010900", {
    FID_COND_MRKT_DIV_CODE: "J",
    FID_INPUT_ISCD: code,
  });
  return investorRows(body.output).slice(0, days);
}

function investorRows(output) {
  const rows = Array.isArray(output) ? output : output ? [output] : [];
  return rows
    .map((r) => ({
      date: r.stck_bsop_date,
      foreign: num(r.frgn_ntby_tr_pbmn),
      institution: num(r.orgn_ntby_tr_pbmn),
      individual: num(r.prsn_ntby_tr_pbmn),
    }))
    .filter((r) => r.date && r.foreign !== null && !(r.foreign === 0 && r.institution === 0 && r.individual === 0));
}

// 외국인·기관 장중 가집계 입력 차수 → 기준 시각 (외국인 09:30·11:20·13:20·14:30, 기관 10:00·11:20·13:20·14:30)
const ESTIMATE_SLOTS = { 1: "09:30", 2: "10:00", 3: "11:20", 4: "13:20", 5: "14:30" };

/**
 * 종목별 외국인·기관 장중 추정 순매수(가집계) 수량, 가장 최근 차수.
 * 증권사 직원이 장중에 집계한 잠정치라 확정치와 다를 수 있다. 데이터가 없으면 null.
 */
export async function stockInvestorEstimate(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/investor-trend-estimate", "HHPTJ04160200", {
    MKSC_SHRN_ISCD: code,
  });
  const rows = (body.output2 || [])
    .map((r) => ({
      slot: Number(r.bsop_hour_gb),
      foreignQty: num(r.frgn_fake_ntby_qty),
      institutionQty: num(r.orgn_fake_ntby_qty),
    }))
    .filter((r) => r.slot && (r.foreignQty || r.institutionQty))
    .sort((a, b) => b.slot - a.slot);
  const r = rows[0];
  return r ? { ...r, asOf: ESTIMATE_SLOTS[r.slot] || null } : null;
}

// ---- 해외 --------------------------------------------------------------------

const US_EXCHANGES = ["NAS", "NYS", "AMS"];

/** 미국 종목 현재가. 거래소를 모르면 NAS→NYS→AMS 순으로 찾는다. */
export async function overseasStockQuote(symbol, exchange) {
  const order = exchange ? [exchange, ...US_EXCHANGES.filter((e) => e !== exchange)] : US_EXCHANGES;
  for (const excd of order) {
    const body = await kisGet("/uapi/overseas-price/v1/quotations/price", "HHDFS00000300", {
      AUTH: "",
      EXCD: excd,
      SYMB: symbol,
    });
    const q = parseOverseasStock(body.output || {});
    if (q.price) return { ...q, exchange: excd };
  }
  throw new KisError(`${symbol}: 미국 거래소에서 찾을 수 없습니다`, { code: "NOT_FOUND" });
}

/** 미국 종목 5분봉, 마지막 세션 */
const MAX_US_PAGES = 4;

export async function overseasStockIntraday(symbol, exchange, now = Date.now()) {
  // 한 번에 최대 120봉. 세션(주간거래~애프터마켓) 전체를 받으려고 이전 세션이 나올 때까지 넘긴다.
  // 다음 페이지 맨 앞에는 날짜가 틀린 행이 다시 오므로(키 비교가 문자열) 이미 받은 행은 건너뛴다.
  const rows = [];
  const seen = new Set();
  let keyb = "";
  for (let page = 0; page < MAX_US_PAGES; page++) {
    const body = await kisGet("/uapi/overseas-price/v1/quotations/inquire-time-itemchartprice", "HHDFS76950200", {
      AUTH: "",
      EXCD: exchange,
      SYMB: symbol,
      NMIN: "5",
      PINC: "1",
      NEXT: page ? "1" : "",
      NREC: "120",
      FILL: "",
      KEYB: keyb,
    });
    const list = body.output2 || [];
    let added = 0;
    for (const r of list) {
      const key = `${r.tymd}|${r.xymd}|${r.xhms}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(r);
      added++;
    }
    const session = rows[0]?.tymd;
    if (!added || list.length < 120 || list.some((r) => r.tymd && r.tymd !== session)) break;
    keyb = overseasNextKey(rows, now);
    if (!keyb) break;
  }
  return parseOverseasMinuteBars(rows, now);
}

/**
 * 해외 지수·환율·금리·금 (기간별시세). 한 번에 현재값과 일봉을 받는다.
 * market: N 해외지수, X 환율, I 국채, S 금선물
 */
export async function overseasIndexDaily(market, code, days = 92) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const body = await kisGet("/uapi/overseas-price/v1/quotations/inquire-daily-chartprice", "FHKST03030100", {
    FID_COND_MRKT_DIV_CODE: market,
    FID_INPUT_ISCD: code,
    FID_INPUT_DATE_1: ymdKst(start),
    FID_INPUT_DATE_2: ymdKst(end),
    FID_PERIOD_DIV_CODE: "D",
  });
  const quote = parseOverseasIndex(body.output1 || {});
  if (!quote.price) throw new KisError(`${market}:${code} 시세 없음`, { code: "NOT_FOUND" });
  return { quote, series: parseDailyBars(body.output2) };
}

// ---- 종목 정보 (관심종목 추가 시 검증·이름 확인) ---------------------------------

/** 국내 6자리 코드 → { name, code } */
export async function domesticSymbolInfo(code) {
  const body = await kisGet("/uapi/domestic-stock/v1/quotations/search-stock-info", "CTPF1002R", {
    PRDT_TYPE_CD: "300",
    PDNO: code,
  });
  const o = body.output || {};
  const name = o.prdt_abrv_name || o.prdt_name;
  if (!name) throw new KisError(`${code}: 종목을 찾을 수 없습니다`, { code: "NOT_FOUND" });
  return { code, name: name.trim() };
}

const US_TYPE = { NAS: "512", NYS: "513", AMS: "529" };

/** 미국 티커 → { symbol, name, exchange } (NAS→NYS→AMS 순으로 찾음) */
export async function overseasSymbolInfo(symbol) {
  for (const [excd, type] of Object.entries(US_TYPE)) {
    try {
      const body = await kisGet("/uapi/overseas-price/v1/quotations/search-info", "CTPF1702R", {
        PRDT_TYPE_CD: type,
        PDNO: symbol,
      });
      const o = body.output || {};
      const name = o.prdt_name || o.prdt_eng_name;
      if (name) return { symbol, name: name.trim(), exchange: excd };
    } catch (e) {
      if (e.code === "NO_CREDENTIALS") throw e;
    }
  }
  throw new KisError(`${symbol}: 미국 거래소에서 찾을 수 없습니다`, { code: "NOT_FOUND" });
}
