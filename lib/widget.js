import { digitsFor, fmtNumber, fmtSigned } from "./format";
import { INTRADAY_GAP_MS, splitAtGaps } from "./series";

const INDEX_LABELS = { KOSPI: "코스피", SPX: "S&P500" };

const round = (n) => Math.round(n * 1000) / 1000;

/**
 * 당일 그래프를 가로세로 0~1 좌표로 바꾼다 (y는 아래가 1). 앱은 크기만 곱해 그린다.
 * base는 전일 종가 점선의 y, lines는 체결 없는 구간에서 끊은 선들. 점이 2개 미만이면 null
 */
export function widgetChart(series, prevClose) {
  if (!series || series.length < 2) return null;
  const hasBase = prevClose !== null && prevClose !== undefined;
  const values = series.map((p) => p.v);
  if (hasBase) values.push(prevClose);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const t0 = series[0].t;
  const tSpan = series.at(-1).t - t0 || 1;
  const y = (v) => (max === min ? 0.5 : round((max - v) / (max - min)));
  return {
    base: hasBase ? y(prevClose) : null,
    lines: splitAtGaps(series, INTRADAY_GAP_MS).map((seg) => seg.map((p) => [round((p.t - t0) / tSpan), y(p.v)])),
  };
}

function quote(card, name) {
  // 조회에 실패한 항목도 자리는 지킨다
  if (card.error) return { name, price: "-", changePct: "-", tone: 0, link: card.link ?? null };
  return {
    name,
    price: fmtNumber(card.price, digitsFor(card)),
    changePct: Number.isFinite(card.changePct) ? `${fmtSigned(card.changePct, 2)}%` : "-",
    tone: Math.sign(card.changePct) || 0,
    link: card.link ?? null,
  };
}

/** 위젯이 그대로 그릴 수 있는 JSON. 국내 종목은 종목명, 미국 종목은 티커로 표시한다 (#82) */
export function widgetJson({ asOf, indexes, stocks }) {
  return {
    asOf,
    indexes: indexes.map((c) => quote(c, INDEX_LABELS[c.id] ?? c.name)),
    stocks: stocks.map((c) => ({
      ...quote(c, c.section === "US_STOCK" ? c.symbol : c.name),
      chart: c.error ? null : widgetChart(c.series, c.prevClose),
    })),
  };
}
