"use client";

import { useEffect, useState } from "react";
import styles from "./dashboard.module.css";

export default function SwiftBarSettings({ onBack, onClose }) {
  const [configured, setConfigured] = useState(false);
  const [createdAt, setCreatedAt] = useState(null);
  const [token, setToken] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    fetch("/api/swiftbar-token", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
        if (active) {
          setConfigured(body.configured);
          setCreatedAt(body.createdAt);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function createToken() {
    if (configured && !window.confirm("기존 토큰을 무효화하고 새 토큰을 발급할까요?")) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/swiftbar-token", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      if (!body.token) throw new Error("서버에서 토큰을 받지 못했습니다");
      setToken(body.token);
      setConfigured(true);
      setCreatedAt(body.createdAt || new Date().toISOString());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function revokeToken() {
    if (!window.confirm("메뉴바 토큰을 폐기할까요? 설정된 SwiftBar 플러그인에서는 더 이상 시세를 가져오지 못합니다.")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/swiftbar-token", { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setConfigured(false);
      setCreatedAt(null);
      setToken(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setError(null);
    } catch {
      setError("클립보드 복사에 실패했습니다. 토큰을 직접 선택해 복사하세요.");
    }
  }

  return (
    <div className={styles.overlay} onClick={() => !busy && onClose()}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="swiftbar-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <h2 id="swiftbar-title">메뉴바 연동</h2>
          <div>
            <button className={styles.btnGhost} onClick={onBack} disabled={busy}>
              뒤로
            </button>
            <button className={styles.btnGhost} onClick={onClose} disabled={busy}>
              닫기
            </button>
          </div>
        </div>

        <p className={styles.tokenHelp}>
          읽기 전용 토큰으로 내 관심종목을 조회합니다. 토큰 원문은 발급할 때만 표시되며, 데이터베이스에는 해시만 저장됩니다.
        </p>
        {loading ? (
          <p className={styles.tokenStatus}>토큰 상태 확인 중…</p>
        ) : configured ? (
          <p className={styles.tokenStatus}>
            메뉴바 토큰이 {createdAt ? `${new Date(createdAt).toLocaleDateString("ko-KR")}에 ` : ""}발급되어 있습니다.
            {!token && " 원문을 다시 보려면 재발급하세요."}
          </p>
        ) : (
          <p className={styles.tokenStatus}>발급된 메뉴바 토큰이 없습니다.</p>
        )}

        {token && (
          <div className={styles.tokenRow}>
            <input
              className={`${styles.input} ${styles.tokenInput}`}
              aria-label="SwiftBar 토큰"
              value={token}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
            <button className={styles.btn} onClick={copyToken}>
              {copied ? "복사됨" : "복사"}
            </button>
          </div>
        )}

        <p className={styles.tokenHelp}>
          SwiftBar 플러그인 변수 <code>BRIEFO_TOKEN</code>에 토큰을 넣고 새로고침하세요. 토큰을 안전한 비밀번호처럼 취급하세요.
        </p>
        {error && <p className={styles.tokenError} role="alert">{error}</p>}

        <div className={styles.tokenActions}>
          <button className={styles.btn} onClick={createToken} disabled={busy || loading}>
            {busy ? "처리 중…" : configured ? "토큰 재발급" : "토큰 만들기"}
          </button>
          {configured && (
            <button className={styles.btnGhost} onClick={revokeToken} disabled={busy || loading}>
              토큰 폐기
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
