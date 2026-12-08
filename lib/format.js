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
  return lines.join("\n") + "\n";
}
