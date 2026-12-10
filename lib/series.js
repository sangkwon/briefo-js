// 그래프용 시계열 도우미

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
