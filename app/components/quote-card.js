import Sparkline from "./sparkline";
import { fmtNumber, fmtSigned, fmtEok, digitsFor } from "@/lib/format";
import styles from "./dashboard.module.css";

// 분봉 사이가 이보다 벌어지면 체결 없는 구간으로 보고 선을 끊는다 (해외 5분봉 기준 봉 2개 이상 빠짐)
const INTRADAY_GAP_MS = 15 * 60 * 1000;

const FLOWS = [
  ["foreign", "외"],
  ["institution", "기"],
  ["individual", "개"],
];

const tone = (n) => (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)");

export default function QuoteCard({ card, ai }) {
  if (card.error) {
    return (
      <div className={`${styles.card} ${styles.cardError}`}>
        <div className={styles.name}>{card.name}</div>
        <div className={styles.error}>{card.error}</div>
      </div>
    );
  }
  const d = digitsFor(card);
  const color = tone(card.change);
  const baseline = card.seriesKind === "daily" ? card.series?.[0]?.v : card.prevClose;
  return (
    <a className={styles.card} href={card.link} target="_blank" rel="noreferrer">
      <div className={styles.head}>
        <span className={styles.name}>{card.name}</span>
        {card.state === "OPEN" && <span className={styles.live}>장중</span>}
      </div>
      <div className={`${styles.price} num`}>
        {fmtNumber(card.price, d)}
        {card.unit && <span className={styles.unit}>{card.unit}</span>}
      </div>
      <div className={`${styles.change} num`} style={{ color }}>
        {fmtSigned(card.change, d)} ({fmtSigned(card.changePct, 2)}%)
      </div>
      {ai && (
        <div className={`${styles.reason} ${ai.muted ? styles.reasonMuted : ""}`} title={ai.muted ? undefined : "AI 추정이라 틀릴 수 있어요"}>
          {ai.text}
        </div>
      )}
      <Sparkline series={card.series} baseline={baseline} marks={card.marks} color={color} gapMs={card.seriesKind === "intraday" ? INTRADAY_GAP_MS : 0} />
      {card.investors && (
        <div className={`${styles.flows} num`} title={`${card.investors.date} 기준 순매수`}>
          {FLOWS.map(([key, label]) => (
            <span key={key}>
              {label} <span style={{ color: tone(card.investors[key]) }}>{fmtEok(card.investors[key])}</span>
            </span>
          ))}
        </div>
      )}
      <div className={styles.foot}>
        <span>{card.investors ? "순매수" : card.seriesKind === "daily" ? "최근 3개월" : "당일"}</span>
        <span className={styles.source}>
          {card.source === "yahoo" ? "Yahoo" : "KIS"}
          {card.stale ? " · 지연" : ""}
        </span>
      </div>
    </a>
  );
}
