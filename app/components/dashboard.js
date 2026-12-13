"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QuoteCard from "./quote-card";
import BriefingCard from "./briefing-card";
import WatchlistEditor from "./watchlist-editor";
import styles from "./dashboard.module.css";
import { IDLE_REFRESH_MS, onVisible, refreshDelayMs } from "@/lib/refresh";

const SECTIONS = [
  ["krIndexes", "국내 지수"],
  ["krStocks", "국내 관심종목"],
  ["usIndexes", "해외 지수"],
  ["usStocks", "해외 관심종목"],
  ["macros", "글로벌 지표"],
];

const MOVE_THRESHOLD = 3; // lib/movers.js와 같게
const MOVERS_REFRESH_MS = 5 * 60 * 1000;

/** 등락 ±3% 관심종목 id 목록 (정렬, 쉼표 구분) */
const moverIds = (data) =>
  [...(data?.krStocks || []), ...(data?.usStocks || [])]
    .filter((c) => !c.error && Math.abs(c.changePct ?? 0) >= MOVE_THRESHOLD)
    .map((c) => c.id)
    .sort()
    .join(",");

export default function Dashboard({ email, version }) {
  const [data, setData] = useState(null);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const router = useRouter();

  // 자동 갱신: 매 갱신이 끝나면 응답(장중 여부)으로 다음 주기를 정해 setTimeout을 건다.
  // 탭이 숨겨져 있으면 타이머를 걸지 않는다.
  const timer = useRef(null);
  const lastAt = useRef(0);
  const delay = useRef(IDLE_REFRESH_MS);
  const loadRef = useRef(null);
  const movers = useRef({ ids: "", at: 0, off: false });

  // "왜 움직였나" 한 줄 (#32): 움직인 종목 구성이 바뀌었거나 5분이 지났을 때만 부른다 (서버도 캐시)
  const loadReasons = useCallback(async (json) => {
    const ids = moverIds(json);
    const m = movers.current;
    if (!ids) setReasons({}); // 기준 아래로 돌아오면 설명을 지운다
    if (m.off || !ids || (ids === m.ids && Date.now() - m.at < MOVERS_REFRESH_MS)) return;
    movers.current = { ...m, ids, at: Date.now() };
    try {
      const res = await fetch("/api/movers", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (body.enabled === false) movers.current.off = true;
      else if (res.ok && body.reasons) setReasons(body.reasons);
    } catch {
      // 한 줄 설명은 부가 정보라 실패해도 조용히 넘긴다
    }
  }, []);

  const schedule = useCallback((ms) => {
    clearTimeout(timer.current);
    timer.current = null;
    if (document.visibilityState !== "visible") return;
    timer.current = setTimeout(() => loadRef.current(), ms);
  }, []);

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    timer.current = null;
    setLoading(true);
    try {
      const res = await fetch("/api/quotes", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      delay.current = refreshDelayMs(json);
      setData(json);
      setError(null);
      loadReasons(json);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
    lastAt.current = Date.now();
    schedule(delay.current);
  }, [router, schedule, loadReasons]);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState !== "visible") {
        clearTimeout(timer.current);
        timer.current = null;
        return;
      }
      const next = onVisible(lastAt.current, delay.current);
      if (next.now) load();
      else schedule(next.waitMs);
    };
    const first = setTimeout(load, 0);
    document.addEventListener("visibilitychange", onChange);
    return () => {
      clearTimeout(first);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, [load, schedule]);

  return (
    <main className={styles.wrap}>
      <header className={styles.top}>
        <div className={styles.brand}>
          <h1 className={styles.logo}>Briefo</h1>
          {version && (
            <span className={`${styles.version} num`} title={version.commit || undefined}>
              {version.label}
            </span>
          )}
        </div>
        <div className={styles.meta}>
          {data && <span className="num">{new Date(data.asOf).toLocaleTimeString("ko-KR")} 기준</span>}
          <button className={styles.btn} onClick={load} disabled={loading}>
            {loading ? "갱신 중…" : "새로고침"}
          </button>
          <button className={styles.btn} onClick={() => setEditing(true)}>
            관심종목 편집
          </button>
          <form action="/auth/signout" method="post">
            <button className={styles.btnGhost} title={email}>
              로그아웃
            </button>
          </form>
        </div>
      </header>

      <BriefingCard />

      {error && <p className={styles.banner}>시세를 불러오지 못했습니다: {error}</p>}
      {!data && !error && <p className={styles.loading}>시세를 불러오는 중…</p>}

      {data &&
        SECTIONS.map(([key, title]) =>
          data[key]?.length ? (
            <section key={key} className={styles.section}>
              <h2 className={styles.sectionTitle}>{title}</h2>
              <div className={styles.grid}>
                {data[key].map((c) => (
                  <QuoteCard key={c.id} card={c} reason={reasons[c.id]} />
                ))}
              </div>
            </section>
          ) : null,
        )}

      {editing && (
        <WatchlistEditor
          onClose={(changed) => {
            setEditing(false);
            if (changed) load();
          }}
        />
      )}
    </main>
  );
}
