"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./dashboard.module.css";

// 서버가 장중 30분, 장외 3시간 캐시하므로 자주 불러도 Gemini 호출은 늘지 않는다
const POLL_MS = 5 * 60 * 1000;

const hm = (iso) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });

/** AI 시황 브리핑 카드 (#31). 제목에 시간대별 모드 라벨을 붙인다 (#40) */
export default function BriefingCard() {
  const [state, setState] = useState({ status: "loading" });
  const timer = useRef(null);

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    try {
      const res = await fetch("/api/briefing", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (json.enabled === false) {
        setState({ status: "off" });
        return; // 키가 없으면 다시 부르지 않는다
      }
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setState({ status: "ok", data: json });
    } catch (e) {
      setState((s) => (s.status === "ok" ? { ...s, data: { ...s.data, stale: true } } : { status: "error", error: e.message }));
    }
    if (document.visibilityState === "visible") timer.current = setTimeout(load, POLL_MS);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const onChange = () => {
      if (document.visibilityState === "visible") load();
      else clearTimeout(timer.current);
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      clearTimeout(first);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, [load]);

  if (state.status === "off") return null;
  return (
    <section className={styles.briefing} aria-live="polite">
      <div className={styles.briefingHead}>
        <span className={styles.briefingTitle}>
          AI 시황 브리핑{state.status === "ok" && state.data.label ? ` · ${state.data.label}` : ""}
        </span>
        {state.status === "ok" && (
          <span className={`${styles.briefingMeta} num`}>
            {hm(state.data.generatedAt)} 생성{state.data.stale ? " · 갱신 실패, 이전 내용" : ""}
          </span>
        )}
      </div>
      {state.status === "loading" && <p className={styles.loading}>브리핑을 만드는 중…</p>}
      {state.status === "error" && <p className={styles.error}>브리핑을 불러오지 못했습니다: {state.error}</p>}
      {state.status === "ok" && (
        <div className={styles.briefingText}>
          {state.data.text
            .split(/\n\s*\n/)
            .map((para) => para.trim())
            .filter(Boolean)
            .map((para, i) => (
              <p key={i}>{para}</p>
            ))}
        </div>
      )}
    </section>
  );
}
