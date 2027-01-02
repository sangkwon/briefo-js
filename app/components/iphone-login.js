"use client";

import { useEffect, useState } from "react";
import styles from "./dashboard.module.css";

/** 아이폰 홈화면 앱에 입력할 일회용 로그인 코드 발급 창 (#80) */
export default function IphoneLogin({ onBack, onClose }) {
  const [issued, setIssued] = useState(null); // { code, until }
  const [left, setLeft] = useState(0); // 남은 초
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!issued) return;
    const timer = setInterval(() => setLeft(Math.max(0, Math.ceil((issued.until - Date.now()) / 1000))), 500);
    return () => clearInterval(timer);
  }, [issued]);

  async function createCode() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login-code", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setIssued({ code: body.code, until: Date.now() + body.expiresInMs });
      setLeft(Math.ceil(body.expiresInMs / 1000));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const active = issued && left > 0;
  return (
    <div className={styles.overlay} onClick={() => !busy && onClose()}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="iphone-login-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <h2 id="iphone-login-title">아이폰 연결</h2>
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
          아이폰 홈화면의 Briefo 앱에서 로그인 화면을 열고 아래 코드를 입력하세요. 코드는 5분 동안 한 번만 쓸 수 있습니다.
        </p>
        {active && (
          <>
            <p className={styles.loginCode}>{`${issued.code.slice(0, 4)}-${issued.code.slice(4)}`}</p>
            <p className={`${styles.loginCodeTime} num`}>
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} 남음
            </p>
          </>
        )}
        {issued && !active && <p className={styles.tokenStatus}>코드가 만료되었습니다. 새 코드를 만드세요.</p>}
        <p className={styles.tokenHelp}>이 코드를 입력한 기기는 내 계정으로 로그인됩니다. 다른 사람에게 알려주지 마세요.</p>
        {error && (
          <p className={styles.tokenError} role="alert">
            {error}
          </p>
        )}

        <div className={styles.tokenActions}>
          <button className={styles.btn} onClick={createCode} disabled={busy}>
            {busy ? "만드는 중…" : issued ? "새 코드 만들기" : "코드 만들기"}
          </button>
        </div>
      </section>
    </div>
  );
}
