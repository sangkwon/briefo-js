// /api/plain 쿼리 해석 (섹션 선택)

/** 평문에 나오는 섹션. FLOW는 투자자별 순매수(FLOW_MARKET·FLOW_STOCK) 묶음 */
export const PLAIN_SECTIONS = ["KR_INDEX", "KR_STOCK", "US_INDEX", "US_STOCK", "MACRO", "FLOW"];

/** ?lite=1: 지수·지표만 (종목·투자자 수급 조회 생략). 메뉴바 위젯 등 자주 부르는 용도 */
export const LITE_SECTIONS = ["KR_INDEX", "US_INDEX", "MACRO"];

// ?lite 처럼 값 없이 써도 켜짐
const truthy = (v) => v !== null && !["0", "false", "no"].includes(v.toLowerCase());

/**
 * URLSearchParams → { sections } 또는 { error }.
 * sections=KR_INDEX,MACRO 처럼 고르면 그 섹션만(순서 무관), lite=1이면 LITE_SECTIONS, 둘 다 없으면 전체.
 * sections가 있으면 lite보다 우선한다. 섹션 이름은 대소문자 무시, FLOW_MARKET·FLOW_STOCK은 FLOW로 본다.
 */
export function parsePlainSections(params) {
  const raw = params.get("sections");
  if (raw !== null) {
    const names = raw
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .map((s) => (s.startsWith("FLOW") ? "FLOW" : s));
    const unknown = names.filter((s) => !PLAIN_SECTIONS.includes(s));
    if (unknown.length) return { error: `알 수 없는 섹션: ${unknown.join(", ")} (가능: ${PLAIN_SECTIONS.join(", ")})` };
    if (!names.length) return { error: `sections가 비어 있음 (가능: ${PLAIN_SECTIONS.join(", ")})` };
    return { sections: PLAIN_SECTIONS.filter((s) => names.includes(s)) };
  }
  if (truthy(params.get("lite"))) return { sections: LITE_SECTIONS };
  return { sections: PLAIN_SECTIONS };
}
