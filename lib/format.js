// 숫자 표시와 /api/plain 텍스트 포맷 (서버·클라이언트 공용)

export function fmtNumber(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export const digitsFor = (card) => (card.digits ?? (card.section === "KR_STOCK" ? 0 : 2));

export function fmtSigned(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  return `${n > 0 ? "+" : ""}${fmtNumber(n, digits)}`;
}

/** 순매수 금액(백만원) → "+1,234억" 형태 */
export function fmtEok(millions) {
  if (millions === null || millions === undefined) return "-";
  const eok = millions / 100;
  return `${eok > 0 ? "+" : ""}${Math.round(eok).toLocaleString("en-US")}억`;
}

const kstIso = (t) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(t))
    .replace(" ", "T");

/** 백만원 → 억원 숫자 (부호 포함, 반올림) */
const eokNum = (millions) => {
  if (millions === null || millions === undefined || Number.isNaN(millions)) return "-";
  const eok = Math.round(millions / 100) || 0; // -0 방지
  return `${eok > 0 ? "+" : ""}${eok.toLocaleString("en-US")}`;
};

const ymdDash = (d) => (d && d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d || "-");

function flowLines(flows) {
  if (!flows) return [];
  const lines = [
    "",
    "# 투자자별 순매수 (KIS). +순매수 / -순매도, 단위 억원, 날짜 최신순",
    "# basis: intraday=당일 장중 누적(KRX 집계) | prelim=당일 장 마감 후 잠정 | final=확정 | est@HH:MM=외국인·기관 장중 가집계(증권사 잠정 수량×현재가, 개인 없음)",
    "FIELDS_FLOW section|name|symbol|date|basis|foreign|institution|individual|source",
  ];
  const groups = [
    ["FLOW_MARKET", flows.markets],
    ["FLOW_STOCK", flows.stocks],
  ];
  for (const [section, items] of groups) {
    for (const it of items || []) {
      if (it.error) {
        lines.push(`${section}|${it.name}|${it.symbol}|ERROR|${it.error.replace(/[|\n]/g, " ")}`);
        continue;
      }
      for (const r of it.rows) {
        lines.push(
          [section, it.name, it.symbol, ymdDash(r.date), r.basis, eokNum(r.foreign), eokNum(r.institution), eokNum(r.individual), "kis"].join("|"),
        );
      }
    }
  }
  return lines;
}

export function plainText(data) {
  const lines = [
    `AS_OF ${kstIso(Date.parse(data.asOf))} Asia/Seoul`,
    "SOURCE KIS Open API (fallback: yahoo-finance); see per-line source",
    "FIELDS section|name|symbol|price|change|ratio_pct|prev_close|low|high|series_at_kst|state|source",
    "",
  ];
  const sections = [data.krIndexes, data.krStocks, data.usIndexes, data.usStocks, data.macros];
  for (const cards of sections) {
    for (const c of cards || []) {
      if (c.error) {
        lines.push(`${c.section}|${c.name}|${c.symbol}|ERROR|${c.error.replace(/[|\n]/g, " ")}`);
        continue;
      }
      const d = digitsFor(c);
      const lows = c.series?.length ? Math.min(...c.series.map((p) => p.v)) : c.low;
      const highs = c.series?.length ? Math.max(...c.series.map((p) => p.v)) : c.high;
      const last = c.series?.at(-1);
      lines.push(
        [
          c.section,
          c.name,
          c.symbol,
          fmtNumber(c.price, d),
          fmtSigned(c.change, d),
          fmtSigned(c.changePct, 2),
          fmtNumber(c.prevClose, d),
          fmtNumber(c.low ?? lows, d),
          fmtNumber(c.high ?? highs, d),
          last ? kstIso(last.t) : "-",
          c.state || "-",
          c.source + (c.stale ? "(stale)" : ""),
        ].join("|"),
      );
    }
  }
  lines.push(...flowLines(data.flows));
  return lines.join("\n") + "\n";
}
