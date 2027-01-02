// 그래프용 시계열 도우미

// 분봉 사이가 이보다 벌어지면 체결 없는 구간으로 보고 선을 끊는다 (해외 5분봉 기준 봉 2개 이상 빠짐)
export const INTRADAY_GAP_MS = 15 * 60 * 1000;

/** 이웃한 점 사이가 gapMs보다 벌어지면 선을 끊는다 → 점 배열의 배열 */
export function splitAtGaps(series, gapMs) {
  const out = [];
  for (const p of series || []) {
    const seg = out.at(-1);
    if (seg && (!gapMs || p.t - seg.at(-1).t <= gapMs)) seg.push(p);
    else out.push([p]);
  }
  return out;
}
