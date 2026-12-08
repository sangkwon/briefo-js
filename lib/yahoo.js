// 야후 파이낸스 차트 API — KIS에 없는 항목(원자재 등)의 보조 출처
export async function yahooDaily(symbol, range = "3mo") {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  const res = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; briefo/1.0)" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`yahoo ${symbol}: HTTP ${res.status}`);
  const body = await res.json();
  const r = body.chart?.result?.[0];
  if (!r) throw new Error(`yahoo ${symbol}: 데이터 없음`);
  const meta = r.meta || {};
  const closes = r.indicators?.quote?.[0]?.close || [];
  const raw = (r.timestamp || [])
    .map((t, i) => ({ t: t * 1000, v: closes[i] }))
    .filter((p) => typeof p.v === "number");
  const series = dedupeByDate(raw, meta.gmtoffset || 0);
  const price = meta.regularMarketPrice ?? series.at(-1)?.v ?? null;
  // 전일 종가: 마지막 일봉이 오늘 세션이면 그 직전 봉, 아니면 마지막 봉
  let prevClose = null;
  if (series.length >= 2) {
    const last = series.at(-1);
    // 같은 거래소 현지 날짜면 마지막 봉이 현재 세션 (환율처럼 24시간 거래하면 시각 차이가 20시간을 넘기도 함)
    const day = (t) => Math.floor((t + (meta.gmtoffset || 0) * 1000) / 86400000);
    const sameSession = meta.regularMarketTime && day(meta.regularMarketTime * 1000) === day(last.t);
    prevClose = sameSession ? series.at(-2).v : last.v;
  }
  prevClose = prevClose ?? meta.chartPreviousClose ?? null;
  // 부동소수 오차(예: 5.004 - 5.004000186)로 "-0.000"이 찍히지 않게 반올림
  const change = price !== null && prevClose !== null ? Math.round((price - prevClose) * 1e6) / 1e6 + 0 : null;
  return {
    quote: {
      price,
      change,
      changePct: change !== null && prevClose ? (change / prevClose) * 100 : null,
      prevClose,
      open: null,
      high: meta.regularMarketDayHigh ?? null,
      low: meta.regularMarketDayLow ?? null,
      volume: meta.regularMarketVolume ?? null,
    },
    series,
  };
}

/** 야후는 환율 등에서 같은 날짜의 일봉을 두 번 주기도 한다. 거래소 현지 날짜 기준 마지막 봉만 남긴다. */
export function dedupeByDate(points, gmtoffsetSec = 0) {
  const day = (t) => Math.floor((t + gmtoffsetSec * 1000) / 86400000);
  const out = [];
  for (const p of points) {
    if (out.length && day(out.at(-1).t) === day(p.t)) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}
