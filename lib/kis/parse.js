// KIS 응답 → 공통 시세 형태로 바꾸는 순수 함수들 (테스트 대상)

export const num = (v) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

// 대비 부호: 1 상한, 2 상승, 3 보합, 4 하한, 5 하락
export function signed(value, signCode) {
  const n = num(value);
  if (n === null) return null;
  const abs = Math.abs(n);
  if (signCode === "4" || signCode === "5") return -abs;
  if (signCode === "3") return 0;
  if (signCode === "1" || signCode === "2") return abs;
  return n;
}

// "20261208" + "093000" → epoch ms (KST)
const DAY = 86400000;

export function kstTime(ymd, hms = "000000") {
  if (!ymd) return null;
  const h = String(hms).padStart(6, "0");
  const iso = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T${h.slice(0, 2)}:${h.slice(2, 4)}:${h.slice(4, 6)}+09:00`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

const round = (n, d = 2) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);

function finish(q) {
  if (q.price !== null && q.change !== null && q.prevClose === null) q.prevClose = round(q.price - q.change, 4);
  if (q.changePct === null && q.change !== null && q.prevClose) q.changePct = round((q.change / q.prevClose) * 100);
  return q;
}

/** 국내주식 현재가 FHKST01010100 output */
export function parseDomesticStock(o) {
  const change = signed(o.prdy_vrss, o.prdy_vrss_sign);
  return finish({
    price: num(o.stck_prpr),
    change,
    changePct: signed(o.prdy_ctrt, o.prdy_vrss_sign),
    prevClose: num(o.stck_prpr) !== null && change !== null ? num(o.stck_prpr) - change : null,
    open: num(o.stck_oprc),
    high: num(o.stck_hgpr),
    low: num(o.stck_lwpr),
    volume: num(o.acml_vol),
  });
}

/** 국내업종 현재지수 FHPUP02100000 output */
export function parseDomesticIndex(o) {
  const price = num(o.bstp_nmix_prpr);
  const change = signed(o.bstp_nmix_prdy_vrss, o.prdy_vrss_sign);
  return finish({
    price,
    change,
    changePct: signed(o.bstp_nmix_prdy_ctrt, o.prdy_vrss_sign),
    prevClose: price !== null && change !== null ? round(price - change, 4) : null,
    open: num(o.bstp_nmix_oprc),
    high: num(o.bstp_nmix_hgpr),
    low: num(o.bstp_nmix_lwpr),
    volume: num(o.acml_vol),
  });
}

/** 해외주식 현재체결가 HHDFS00000300 output */
export function parseOverseasStock(o) {
  return finish({
    price: num(o.last),
    change: signed(o.diff, o.sign),
    changePct: signed(o.rate, o.sign),
    prevClose: num(o.base),
    open: null,
    high: null,
    low: null,
    volume: num(o.tvol),
  });
}

/** 해외 지수/환율/금리 기간별시세 FHKST03030100 output1 */
export function parseOverseasIndex(o) {
  return finish({
    price: num(o.ovrs_nmix_prpr),
    change: signed(o.ovrs_nmix_prdy_vrss, o.prdy_vrss_sign),
    changePct: signed(o.prdy_ctrt, o.prdy_vrss_sign),
    prevClose: num(o.ovrs_nmix_prdy_clpr),
    open: num(o.ovrs_prod_oprc),
    high: num(o.ovrs_prod_hgpr),
    low: num(o.ovrs_prod_lwpr),
    volume: num(o.acml_vol),
  });
}

/** 국내 분봉(FHKST03010230 output2, 최신순) → 같은 영업일의 [{t, v}] 오름차순 */
export function parseDomesticMinuteBars(rows, sessionDate) {
  const out = [];
  for (const r of rows || []) {
    if (sessionDate && r.stck_bsop_date !== sessionDate) continue;
    if (r.stck_cntg_hour < "090000" || r.stck_cntg_hour > "153000") continue; // 정규장만
    const t = kstTime(r.stck_bsop_date, r.stck_cntg_hour);
    const v = num(r.stck_prpr);
    if (t !== null && v !== null) out.push({ t, v });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * 국내 분봉(최신순) → 그날 정규장의 { close, high, low, lastBar }. 봉이 없으면 null.
 * 현재가 API(시장 구분 J=KRX)는 16:00~20:00 KRX 애프터마켓 체결까지 반영하므로 정규장 종가는 분봉에서 구한다.
 */
export function regularSessionSummary(rows, sessionDate) {
  const bars = (rows || []).filter(
    (r) => r.stck_bsop_date === sessionDate && r.stck_cntg_hour >= "090000" && r.stck_cntg_hour <= "153000" && num(r.stck_prpr) !== null,
  );
  if (!bars.length) return null;
  const last = bars.reduce((a, r) => (r.stck_cntg_hour > a.stck_cntg_hour ? r : a));
  return {
    close: num(last.stck_prpr),
    high: Math.max(...bars.map((r) => num(r.stck_hgpr) ?? num(r.stck_prpr))),
    low: Math.min(...bars.map((r) => num(r.stck_lwpr) ?? num(r.stck_prpr))),
    lastBar: last.stck_cntg_hour,
  };
}

/** 현재가 시세를 정규장 종가 기준으로 바꾼다. 전일 종가는 그대로 두고 등락을 다시 계산한다 */
export function atRegularClose(quote, regular) {
  const change = quote.prevClose === null ? null : regular.close - quote.prevClose;
  return {
    ...quote,
    price: regular.close,
    change,
    changePct: change !== null && quote.prevClose ? round((change / quote.prevClose) * 100) : null,
    high: regular.high,
    low: regular.low,
  };
}

/** 국내 지수 시간별(FHPUP02110200 output, 날짜 없음) → sessionDate의 정규장 [{t, v}] 오름차순 */
export function parseDomesticIndexBars(rows, sessionDate) {
  return (rows || [])
    .filter((r) => r.bsop_hour >= "090000" && r.bsop_hour <= "153000")
    .map((r) => ({ t: kstTime(sessionDate, r.bsop_hour), v: num(r.bstp_nmix_prpr) }))
    .filter((p) => p.t !== null && p.v !== null)
    .sort((a, b) => a.t - b.t);
}

/**
 * 해외 분봉 HHDFS76950200 output2 (최신순) → 마지막 세션 행과 보정한 시각 [{ row, t }] (최신순).
 * KIS는 일부 행의 날짜(kymd·xymd)를 하루 틀리게 준다(시각은 맞음). 행 순서는 정확하므로
 * 최신 행부터 거슬러 가며, 바로 앞(더 최신) 행보다 이르면서 가장 가까운 날짜로 맞춘다.
 */
function correctOverseasRows(rows, now) {
  const list = (rows || []).filter((r) => num(r.last) !== null);
  if (!list.length) return [];
  const session = list[0].tymd || list[0].xymd;
  const same = list
    .filter((r) => (r.tymd || r.xymd) === session)
    .map((row) => ({ row, raw: kstTime(row.kymd, row.khms) }))
    .filter((p) => p.raw !== null);
  const soon = now + 10 * 60 * 1000;
  const out = [];
  let limit = null;
  for (let i = 0; i < same.length; i++) {
    const { row, raw } = same[i];
    let t;
    if (limit === null) {
      // 최신 행: 기준이 없으니 그대로 쓰되, 미래면 하루 빼고, 바로 다음 행보다 이르면 하루 더한다
      t = raw;
      if (t > soon) t -= DAY;
      else if (same[i + 1] && same[i + 1].raw >= t && t + DAY <= soon) t += DAY;
    } else {
      t = [raw + DAY, raw, raw - DAY].find((c) => c < limit);
      if (t === undefined) continue; // 중복·역순 행은 버린다
    }
    out.push({ row, t });
    limit = t;
  }
  return out;
}

/** 해외 분봉 → 마지막 세션만, 오름차순 [{t, v}] */
export function parseOverseasMinuteBars(rows, now = Date.now()) {
  return correctOverseasRows(rows, now)
    .map(({ row, t }) => ({ t, v: num(row.last) }))
    .reverse();
}

const utcMs = (ymd, hms = "000000") =>
  Date.parse(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T${hms.slice(0, 2)}:${hms.slice(2, 4)}:${hms.slice(4, 6)}Z`);

/**
 * 해외 분봉 다음 페이지 키(KEYB): 가장 오래된 행의 현지 일자+시각(YYYYMMDDHHMMSS).
 * 그 행의 날짜도 틀릴 수 있어서 보정한 시각에서 현지-한국 시차를 빼 다시 만든다.
 */
export function overseasNextKey(rows, now = Date.now()) {
  const last = correctOverseasRows(rows, now).at(-1);
  if (!last?.row.xymd || !last.row.xhms) return null;
  const offset = kstTime(last.row.kymd, last.row.khms) - utcMs(last.row.xymd, String(last.row.xhms).padStart(6, "0"));
  const d = new Date(last.t - offset);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

/** 기간별시세 output2 (최신순) → [{t, v}] 오름차순 */
export function parseDailyBars(rows, priceField = "ovrs_nmix_prpr") {
  return (rows || [])
    .map((r) => ({ t: kstTime(r.stck_bsop_date), v: num(r[priceField]) }))
    .filter((p) => p.t !== null && p.v !== null)
    .sort((a, b) => a.t - b.t);
}

/** 국내 일별 시세(FHKST01010400 output, 최신순)에서 거래가 있었던 마지막 날 → 시세 */
export function lastDomesticStockSession(rows) {
  const r = (rows || []).find((x) => num(x.acml_vol) > 0 && num(x.stck_clpr) !== null);
  if (!r) return null;
  const price = num(r.stck_clpr);
  const change = signed(r.prdy_vrss, r.prdy_vrss_sign);
  return {
    date: r.stck_bsop_date,
    quote: finish({
      price,
      change,
      changePct: signed(r.prdy_ctrt, r.prdy_vrss_sign),
      prevClose: change !== null ? price - change : null,
      open: num(r.stck_oprc),
      high: num(r.stck_hgpr),
      low: num(r.stck_lwpr),
      volume: num(r.acml_vol),
    }),
  };
}

/** 국내 지수 일별(FHPUP02120000 output2, 최신순) → { date, quote, series(오름차순) } */
export function lastDomesticIndexSession(rows) {
  const list = (rows || []).filter((x) => num(x.bstp_nmix_prpr) !== null && num(x.acml_vol) > 0);
  const r = list[0];
  if (!r) return null;
  const price = num(r.bstp_nmix_prpr);
  const change = signed(r.bstp_nmix_prdy_vrss, r.prdy_vrss_sign);
  return {
    date: r.stck_bsop_date,
    quote: finish({
      price,
      change,
      changePct: signed(r.bstp_nmix_prdy_ctrt, r.prdy_vrss_sign),
      prevClose: change !== null ? round(price - change, 4) : null,
      open: num(r.bstp_nmix_oprc),
      high: num(r.bstp_nmix_hgpr),
      low: num(r.bstp_nmix_lwpr),
      volume: num(r.acml_vol),
    }),
    series: parseDailyBars(list, "bstp_nmix_prpr"),
  };
}

/** 오늘 체결이 없는 응답인지 (장 시작 전: 고가·거래량 0) */
export const noTradesToday = (q) => !q || !q.volume || !q.high;

/** 국내휴장일조회(CTCA0903R) output → [{ date: YYYYMMDD, open }]. open은 개장일 여부(opnd_yn) */
export function parseHolidays(rows) {
  return (Array.isArray(rows) ? rows : rows ? [rows] : [])
    .filter((r) => /^\d{8}$/.test(r?.bass_dt || ""))
    .map((r) => ({ date: r.bass_dt, open: r.opnd_yn === "Y" }));
}
