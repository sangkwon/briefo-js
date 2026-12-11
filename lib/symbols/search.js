// 종목 검색: 코드·티커·한글명·영문명. 정확히 일치 → 앞부분 일치 → 포함 순, 같은 순위면 주식이 먼저, 이름이 짧은 것이 먼저.

/** 비교용: 소문자, 공백·일부 기호 제거 */
export const norm = (s) => String(s || "").toLowerCase().replace(/[\s.\-&,'()]/g, "");

/** 검색용 필드를 미리 정규화해 둔다 */
export function buildIndex(items) {
  return items.map((it) => ({ ...it, _s: it.symbol.toLowerCase(), _n: norm(it.name), _e: norm(it.nameEn) }));
}

function rank(it, q) {
  if (it._s === q) return 0;
  if (it._n === q || it._e === q) return 1;
  if (it._s.startsWith(q)) return 2;
  if (it._n.startsWith(q) || it._e.startsWith(q)) return 3;
  if (it._n.includes(q) || it._e.includes(q)) return 4;
  return -1;
}

/** index: buildIndex 결과. 결과에서 내부 필드는 뺀다 */
export function searchSymbols(index, query, limit = 10) {
  const q = norm(query);
  if (!q) return [];
  const hits = [];
  for (const it of index) {
    const r = rank(it, q);
    if (r >= 0) hits.push([r, it]);
  }
  hits.sort(
    ([ra, a], [rb, b]) =>
      ra - rb ||
      (a.group === "ST" ? 0 : 1) - (b.group === "ST" ? 0 : 1) ||
      a._n.length - b._n.length ||
      a.symbol.localeCompare(b.symbol),
  );
  return hits.slice(0, limit).map(([, { market, symbol, name, nameEn, exchange }]) => ({
    market,
    symbol,
    name,
    ...(nameEn ? { nameEn } : {}),
    ...(exchange ? { exchange } : {}),
  }));
}
