// 작은 SVG 선 그래프. baseline(전일 종가 등)은 점선으로 표시
export default function Sparkline({ series, baseline, color, width = 220, height = 48 }) {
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
  const d = series.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      {baseline !== null && baseline !== undefined && (
        <line x1="0" x2={width} y1={y(baseline)} y2={y(baseline)} stroke="var(--muted)" strokeDasharray="3 3" strokeWidth="1" opacity="0.6" />
      )}
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
