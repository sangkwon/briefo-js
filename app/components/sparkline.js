import { splitAtGaps } from "@/lib/series";

// 작은 SVG 선 그래프. baseline(전일 종가 등)은 점선으로 표시.
// gapMs를 주면 그보다 긴 공백(체결 없는 구간)은 선을 잇지 않는다. 홀로 남은 점은 작은 점으로 그린다.
export default function Sparkline({ series, baseline, color, gapMs = 0, marks = [], width = 220, height = 48 }) {
  if (!series || series.length < 2) return <div style={{ height }} />;
  const values = series.map((p) => p.v);
  if (baseline !== null && baseline !== undefined) values.push(baseline);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const t0 = series[0].t;
  const tSpan = series.at(-1).t - t0 || 1;
  const x = (t) => ((t - t0) / tSpan) * width;
  const y = (v) => height - 2 - ((v - min) / span) * (height - 4);
  const pt = (p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
  const d = splitAtGaps(series, gapMs)
    .map((seg) => (seg.length === 1 ? `M${pt(seg[0])}l0,0` : seg.map((p, i) => `${i ? "L" : "M"}${pt(p)}`).join("")))
    .join("");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      {baseline !== null && baseline !== undefined && (
        <line x1="0" x2={width} y1={y(baseline)} y2={y(baseline)} stroke="var(--muted)" strokeDasharray="3 3" strokeWidth="1" opacity="0.6" />
      )}
      {(marks || [])
        .filter((m) => m >= t0 && m <= series.at(-1).t)
        .map((m) => (
          <line key={m} x1={x(m)} x2={x(m)} y1="0" y2={height} stroke="var(--muted)" strokeWidth="1" opacity="0.5" vectorEffect="non-scaling-stroke" />
        ))}
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
