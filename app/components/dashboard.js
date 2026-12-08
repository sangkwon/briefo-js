"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QuoteCard from "./quote-card";
import WatchlistEditor from "./watchlist-editor";
import styles from "./dashboard.module.css";

const REFRESH_MS = 5 * 60 * 1000;

const SECTIONS = [
  ["krIndexes", "국내 지수"],
  ["krStocks", "국내 관심종목"],
  ["usIndexes", "해외 지수"],
  ["usStocks", "해외 관심종목"],
  ["macros", "글로벌 지표"],
];

export default function Dashboard({ email }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/quotes", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData(await res.json());
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  return (
    <main className={styles.wrap}>
      <header className={styles.top}>
        <h1 className={styles.logo}>Briefo</h1>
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

      {error && <p className={styles.banner}>시세를 불러오지 못했습니다: {error}</p>}
      {!data && !error && <p className={styles.loading}>시세를 불러오는 중…</p>}

      {data &&
        SECTIONS.map(([key, title]) =>
          data[key]?.length ? (
            <section key={key} className={styles.section}>
              <h2 className={styles.sectionTitle}>{title}</h2>
              <div className={styles.grid}>
                {data[key].map((c) => (
                  <QuoteCard key={c.id} card={c} />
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
