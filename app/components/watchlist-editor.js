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
  // 자연어로 추가 (#33): 문장 → 후보(사용자가 확인 후 추가)
  const [nlText, setNlText] = useState("");
  const [nlBusy, setNlBusy] = useState(false);
  const [nlErr, setNlErr] = useState(null);
  const [cands, setCands] = useState(null); // [{ action, query, options, key, checked }]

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

  /** POST /api/watchlist → 추가된 항목, 실패하면 에러 메시지를 던진다 */
  async function postItem(item) {
    const res = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(item),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    setItems((xs) => [...xs, body]);
    setChanged(true);
    return body;
  }

  async function addItem(item) {
    setBusy(true);
    setMsg(null);
    setOpen(false);
    try {
      await postItem(item);
      setSymbol("");
      setHits(null);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  const keyOf = (o) => `${o.market}:${o.symbol}`;
  const owned = (key) => items?.some((x) => keyOf(x) === key);

  async function parseText(e) {
    e.preventDefault();
    const text = nlText.trim();
    if (!text) return;
    setNlBusy(true);
    setNlErr(null);
    setCands(null);
    try {
      const res = await fetch("/api/watchlist/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      const list = body.candidates.map((c) => {
        const key = c.pick ? keyOf(c.pick) : "";
        const cand = { action: c.action, query: c.query, options: c.options, key };
        return { ...cand, checked: applicable({ ...cand, checked: true }) };
      });
      setCands(list);
      if (!list.length) setNlErr("문장에서 종목을 찾지 못했습니다.");
    } catch (err) {
      setNlErr(err.message);
    } finally {
      setNlBusy(false);
    }
  }

  const updateCand = (i, patch) => setCands((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  /** 적용할 수 있는 후보: 추가는 아직 없는 종목, 제거는 지금 있는 종목 */
  const applicable = (c) => c.checked && !!c.key && (c.action === "remove" ? owned(c.key) : !owned(c.key));

  async function applyCandidates() {
    const chosen = cands.filter(applicable);
    setNlBusy(true);
    setNlErr(null);
    const failed = [];
    for (const c of chosen) {
      const o = c.options.find((x) => keyOf(x) === c.key);
      try {
        if (c.action === "remove") {
          const item = items.find((x) => keyOf(x) === c.key);
          const res = await fetch(`/api/watchlist?id=${item.id}`, { method: "DELETE" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          setItems((xs) => xs.filter((x) => x.id !== item.id));
          setChanged(true);
        } else {
          await postItem({ market: o.market, symbol: o.symbol, name: o.name });
        }
      } catch (err) {
        failed.push(`${o.name}: ${err.message}`);
      }
    }
    setNlBusy(false);
    if (failed.length) setNlErr(failed.join(" / "));
    else {
      setCands(null);
      setNlText("");
    }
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
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="관심종목 편집" onClick={(e) => e.stopPropagation()}>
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

        <form onSubmit={parseText} className={styles.addRow}>
          <input
            className={`${styles.input} ${combo.nlInput}`}
            value={nlText}
            onChange={(e) => setNlText(e.target.value)}
            placeholder="말로 추가·제거 (예: 엔비디아 추가, 현대차 제거)"
            maxLength={200}
            aria-label="말로 관심종목 추가·제거"
          />
          <button className={styles.btn} disabled={nlBusy || !nlText.trim()}>
            {nlBusy ? "찾는 중…" : "찾기"}
          </button>
        </form>
        {nlErr && <p className={styles.error}>{nlErr}</p>}
        {cands?.length > 0 && (
          <div className={combo.nlBox}>
            <ul className={combo.nlList}>
              {cands.map((c, i) => {
                const remove = c.action === "remove";
                const have = !!c.key && owned(c.key);
                const blocked = !c.key || (remove ? !have : have);
                const verb = remove ? "삭제" : "추가";
                return (
                  <li key={i} className={combo.nlItem}>
                    <input
                      type="checkbox"
                      checked={c.checked && !blocked}
                      disabled={blocked}
                      onChange={(e) => updateCand(i, { checked: e.target.checked })}
                      aria-label={`${c.query} ${verb}`}
                    />
                    <span className={`${combo.nlVerb} ${remove ? combo.nlRemove : ""}`}>{verb}</span>
                    {c.options.length ? (
                      <select
                        className={`${styles.input} ${combo.nlSelect}`}
                        value={c.key}
                        onChange={(e) => updateCand(i, { key: e.target.value, checked: true })}
                      >
                        {c.options.map((o) => (
                          <option key={keyOf(o)} value={keyOf(o)}>
                            {o.market === "KR" ? "국내" : "미국"} · {o.name} ({o.symbol})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={combo.nlMiss}>
                        &ldquo;{c.query}&rdquo; {remove ? "관심종목에 없습니다" : "종목을 찾지 못했습니다"}
                      </span>
                    )}
                    {!remove && have && <span className={combo.nlHave}>이미 있음</span>}
                  </li>
                );
              })}
            </ul>
            <div className={combo.nlActions}>
              <button type="button" className={styles.btnGhost} onClick={() => setCands(null)}>
                취소
              </button>
              <button
                type="button"
                className={styles.btn}
                disabled={nlBusy || !cands.some(applicable)}
                onClick={applyCandidates}
              >
                {(() => {
                  const n = cands.filter(applicable);
                  const add = n.filter((c) => c.action !== "remove").length;
                  const del = n.length - add;
                  return [add && `${add}개 추가`, del && `${del}개 삭제`].filter(Boolean).join(" · ") || "적용";
                })()}
              </button>
            </div>
          </div>
        )}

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
