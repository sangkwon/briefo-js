import Sparkline from "./sparkline";
import { fmtNumber, fmtSigned, fmtEok, digitsFor } from "@/lib/format";
import styles from "./dashboard.module.css";

const tone = (n) => (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)");

export default function QuoteCard({ card }) {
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
      <Sparkline series={card.series} baseline={baseline} color={color} />
      <div className={styles.foot}>
        {card.investors ? (
          <span className="num" title={`${card.investors.date} 기준 순매수`}>
            외 {fmtEok(card.investors.foreign)} · 기 {fmtEok(card.investors.institution)} · 개 {fmtEok(card.investors.individual)}
          </span>
        ) : (
          <span>{card.seriesKind === "daily" ? "최근 3개월" : "당일"}</span>
        )}
        <span className={styles.source}>
          {card.source === "yahoo" ? "Yahoo" : "KIS"}
          {card.stale ? " · 지연" : ""}
        </span>
      </div>
    </a>
  );
}
