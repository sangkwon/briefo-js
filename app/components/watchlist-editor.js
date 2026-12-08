"use client";

import { useEffect, useState } from "react";
import styles from "./dashboard.module.css";

export default function WatchlistEditor({ onClose }) {
  const [items, setItems] = useState(null);
  const [market, setMarket] = useState("KR");
  const [symbol, setSymbol] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    fetch("/api/watchlist")
      .then((r) => r.json())
      .then(setItems)
      .catch((e) => setMsg(e.message));
  }, []);

  async function add(e) {
    e.preventDefault();
    if (!symbol.trim()) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ market, symbol }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(body.error || `HTTP ${res.status}`);
    setItems((xs) => [...xs, body]);
    setSymbol("");
    setChanged(true);
  }

  async function remove(id) {
    const res = await fetch(`/api/watchlist?id=${id}`, { method: "DELETE" });
    if (!res.ok) return setMsg(`삭제 실패: HTTP ${res.status}`);
    setItems((xs) => xs.filter((x) => x.id !== id));
    setChanged(true);
  }

  async function move(index, delta) {
    const next = [...items];
    const j = index + delta;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    setItems(next);
    setChanged(true);
    const res = await fetch("/api/watchlist", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: next.map((x) => x.id) }),
    });
    if (!res.ok) setMsg(`순서 저장 실패: HTTP ${res.status}`);
  }

  return (
    <div className={styles.overlay} onClick={() => onClose(changed)}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHead}>
          <h2>관심종목</h2>
          <button className={styles.btnGhost} onClick={() => onClose(changed)}>
            닫기
          </button>
        </div>

        <form onSubmit={add} className={styles.addRow}>
          <select value={market} onChange={(e) => setMarket(e.target.value)} className={styles.input}>
            <option value="KR">국내</option>
            <option value="US">미국</option>
          </select>
          <input
            className={styles.input}
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder={market === "KR" ? "종목코드 (예: 005930)" : "티커 (예: NVDA)"}
          />
          <button className={styles.btn} disabled={busy}>
            {busy ? "확인 중…" : "추가"}
          </button>
        </form>
        {msg && <p className={styles.error}>{msg}</p>}

        {!items ? (
          <p className={styles.loading}>불러오는 중…</p>
        ) : (
          <ul className={styles.list}>
            {items.map((it, i) => (
              <li key={it.id} className={styles.listItem}>
                <span className={styles.badge}>{it.market === "KR" ? "국내" : "미국"}</span>
                <span className={styles.itemName}>{it.name}</span>
                <span className={`${styles.itemSym} num`}>{it.symbol}</span>
                <button className={styles.iconBtn} onClick={() => move(i, -1)} aria-label="위로">
                  ↑
                </button>
                <button className={styles.iconBtn} onClick={() => move(i, 1)} aria-label="아래로">
                  ↓
                </button>
                <button className={styles.iconBtn} onClick={() => remove(it.id)} aria-label="삭제">
                  ✕
                </button>
              </li>
            ))}
            {!items.length && <li className={styles.loading}>관심종목이 없습니다.</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
