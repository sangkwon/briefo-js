"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./dashboard.module.css";
import combo from "./watchlist-editor.module.css";

const SEARCH_DELAY_MS = 150;

export default function WatchlistEditor({ onClose }) {
  const [items, setItems] = useState(null);
  const [market, setMarket] = useState("KR");
  const [symbol, setSymbol] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [changed, setChanged] = useState(false);
  // 자동완성: 이름·코드·티커로 검색한 후보, 키보드로 고른 위치, 목록 표시 여부
  const [hits, setHits] = useState(null);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [searchErr, setSearchErr] = useState(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    fetch("/api/watchlist")
      .then((r) => r.json())
      .then(setItems)
      .catch((e) => setMsg(e.message));
    fetch("/api/symbols").catch(() => {}); // 종목 색인을 미리 불러 첫 검색을 빠르게
  }, []);

  useEffect(() => {
    const q = symbol.trim();
    const seq = ++searchSeq.current;
    const ctrl = new AbortController();
    const timer = setTimeout(
      async () => {
        if (!q) {
          setHits(null);
          return;
        }
        try {
          const res = await fetch(`/api/symbols?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
          const body = await res.json().catch(() => ({}));
          if (seq !== searchSeq.current) return;
          setHits(res.ok && Array.isArray(body) ? body : []);
          setSearchErr(res.ok ? null : body.error || `HTTP ${res.status}`);
          setActive(-1);
        } catch (e) {
          if (e.name === "AbortError" || seq !== searchSeq.current) return;
          setHits([]);
          setSearchErr(e.message);
        }
      },
      q ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [symbol]);

  async function addItem(item) {
    setBusy(true);
    setMsg(null);
    setOpen(false);
    const res = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(item),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(body.error || `HTTP ${res.status}`);
    setItems((xs) => [...xs, body]);
    setSymbol("");
    setHits(null);
    setChanged(true);
  }

  function add(e) {
    e.preventDefault();
    if (open && hits?.[active]) return pick(hits[active]);
    if (!symbol.trim()) return;
    // 후보를 고르지 않으면 지금처럼 선택한 시장의 코드·티커로 추가
    addItem({ market, symbol });
  }

  function pick(hit) {
    setMarket(hit.market);
    addItem({ market: hit.market, symbol: hit.symbol, name: hit.name });
  }

  function onKeyDown(e) {
    if (!hits?.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const n = hits.length;
      setActive((i) => (e.key === "ArrowDown" ? (i >= n - 1 ? 0 : i + 1) : i <= 0 ? n - 1 : i - 1));
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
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
            onChange={(e) => {
              setSymbol(e.target.value);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            placeholder="종목명·코드·티커 (예: 삼성전자, apple)"
            role="combobox"
            aria-expanded={open && !!hits}
            aria-controls="symbol-suggest"
            aria-activedescendant={active >= 0 ? `symbol-opt-${active}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
          />
          <button className={styles.btn} disabled={busy}>
            {busy ? "확인 중…" : "추가"}
          </button>
        </form>
        {open && hits && (
          <ul id="symbol-suggest" role="listbox" className={combo.suggest}>
            {hits.map((h, i) => (
              <li
                key={`${h.market}:${h.symbol}`}
                id={`symbol-opt-${i}`}
                role="option"
                aria-selected={i === active}
                className={combo.option}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(h)}
              >
                <span className={styles.badge}>{h.market === "KR" ? "국내" : "미국"}</span>
                <span className={combo.optName}>
                  {h.name}
                  {h.nameEn && h.nameEn !== h.name && <span className={combo.optSub}>{h.nameEn}</span>}
                </span>
                <span className={`${combo.optSym} num`}>{h.symbol}</span>
              </li>
            ))}
            {!hits.length && (
              <li className={combo.hint}>
                {searchErr ? `종목 검색을 쓸 수 없습니다 (${searchErr}).` : "검색 결과가 없습니다."} 왼쪽에서 시장을 고르고
                코드·티커를 직접 입력해 추가할 수 있습니다.
              </li>
            )}
          </ul>
        )}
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
