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

/** 해외 분봉 HHDFS76950200 output2 (최신순, kymd/khms 한국시각) → 마지막 세션만 */
export function parseOverseasMinuteBars(rows) {
  const list = (rows || []).filter((r) => num(r.last) !== null);
  if (!list.length) return [];
  const session = list[0].tymd || list[0].xymd;
  return list
    .filter((r) => (r.tymd || r.xymd) === session)
    .map((r) => ({ t: kstTime(r.kymd, r.khms), v: num(r.last) }))
    .filter((p) => p.t !== null)
    .sort((a, b) => a.t - b.t);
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
