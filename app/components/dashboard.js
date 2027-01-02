"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QuoteCard from "./quote-card";
import BriefingCard from "./briefing-card";
import WatchlistEditor from "./watchlist-editor";
import Connections from "./connections";
import LoginRequired from "./login-required";
import { usePullRefresh } from "./use-pull-refresh";
import styles from "./dashboard.module.css";
import { PULL_TRIGGER_PX } from "@/lib/pull-refresh";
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

/** guest: 로그아웃 상태. 공용 지수·지표만 읽기 전용으로 보여주고, 관심종목 편집·연동을 누르면 로그인을 안내한다 (#42) */
export default function Dashboard({ guest = false, email, version }) {
  const [data, setData] = useState(null);
  const [reasons, setReasons] = useState({});
  // AI 줄 상태 (#37): unknown(첫 응답 전) | on | off(키 없음 → 줄 숨김), loading: 요청 중
  const [ai, setAi] = useState({ mode: "unknown", loading: false });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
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
    if (m.off) return;
    // 처음 한 번은 움직인 종목이 없어도 불러 기능이 켜져 있는지 확인한다 (서버는 이때 Gemini를 부르지 않음)
    const first = m.at === 0;
    if (!first && (!ids || (ids === m.ids && Date.now() - m.at < MOVERS_REFRESH_MS))) return;
    movers.current = { ...m, ids, at: Date.now() };
    setAi((a) => ({ ...a, loading: true }));
    try {
      const res = await fetch("/api/movers", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (body.enabled === false) {
        movers.current.off = true;
        setAi({ mode: "off", loading: false });
        return;
      }
      if (res.ok && body.reasons) setReasons(body.reasons);
    } catch {
      // 한 줄 설명은 부가 정보라 실패해도 조용히 넘긴다 (해당 종목은 "원인 미확인"으로 보인다)
    }
    setAi({ mode: "on", loading: false });
  }, []);

  /**
   * 관심종목 카드의 AI 줄: 설명 > 검색 중(±3% 종목, 요청 중이거나 첫 응답 전)
   * > 원인 미확인(±3% 종목인데 설명을 못 받음) > 등락폭 3% 미만(대상 아님). 기능이 꺼져 있으면 null
   */
  const aiLine = (c) => {
    if (ai.mode === "off" || (c.section !== "KR_STOCK" && c.section !== "US_STOCK")) return null;
    if (reasons[c.id]) return { text: reasons[c.id] };
    const mover = !c.error && Math.abs(c.changePct ?? 0) >= MOVE_THRESHOLD;
    if (mover && (ai.loading || ai.mode === "unknown")) return { text: "변동 원인 분석 중…", muted: true };
    if (mover) return { text: "원인 미확인", muted: true };
    if (c.error) return { text: "시세 없음", muted: true };
    return { text: `등락폭 ${MOVE_THRESHOLD}% 미만`, muted: true };
  };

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
      // 공용 시세는 브라우저·CDN 캐시(30초)를 그대로 쓴다
      const res = guest ? await fetch("/api/market") : await fetch("/api/quotes", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      delay.current = refreshDelayMs(json);
      setData(json);
      setError(null);
      if (!guest) loadReasons(json);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
    lastAt.current = Date.now();
    schedule(delay.current);
  }, [guest, router, schedule, loadReasons]);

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

  const pull = usePullRefresh(() => !loading && load());

  return (
    <main className={styles.wrap}>
      {pull > 0 && (
        <div className={styles.pull} style={{ height: pull }} aria-hidden="true">
          {pull >= PULL_TRIGGER_PX ? "놓으면 새로고침" : "당겨서 새로고침"}
        </div>
      )}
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
          {(data || error) && (
            <button className={`${styles.asOf} num`} onClick={load} disabled={loading} title="눌러서 새로고침">
              {loading ? "갱신 중…" : data ? `${new Date(data.asOf).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })} 기준` : "다시 시도"}
            </button>
          )}
          <button className={styles.btn} onClick={() => setEditing(true)}>
            관심종목 편집
          </button>
          <button className={styles.btn} onClick={() => setLinking(true)}>
            연동
          </button>
          {guest ? (
            <Link className={styles.btn} href="/login">
              로그인
            </Link>
          ) : (
            <form action="/auth/signout" method="post">
              <button className={styles.btnGhost} title={email}>
                로그아웃
              </button>
            </form>
          )}
        </div>
      </header>

      {guest ? (
        <p className={styles.guestNote}>로그인하면 관심종목 시세와 AI 시황 브리핑을 함께 볼 수 있습니다.</p>
      ) : (
        <BriefingCard />
      )}

      {error && <p className={styles.banner}>시세를 불러오지 못했습니다: {error}</p>}
      {!data && !error && <p className={styles.loading}>시세를 불러오는 중…</p>}

      {data &&
        SECTIONS.map(([key, title]) =>
          data[key]?.length ? (
            <section key={key} className={styles.section}>
              <h2 className={styles.sectionTitle}>{title}</h2>
              <div className={styles.grid}>
                {data[key].map((c) => (
                  <QuoteCard key={c.id} card={c} ai={aiLine(c)} />
                ))}
              </div>
            </section>
          ) : null,
        )}

      {guest && editing && <LoginRequired feature="관심종목 편집" onClose={() => setEditing(false)} />}
      {guest && linking && <LoginRequired feature="연동" onClose={() => setLinking(false)} />}
      {!guest && editing && (
        <WatchlistEditor
          onClose={(changed) => {
            setEditing(false);
            if (changed) load();
          }}
        />
      )}
      {!guest && linking && <Connections onClose={() => setLinking(false)} />}
    </main>
  );
}
