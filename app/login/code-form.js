"use client";

import { useState } from "react";
import styles from "./login.module.css";

/** 로그인된 대시보드에서 만든 일회용 코드로 로그인 (#80) */
export default function CodeForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    const code = new FormData(e.currentTarget).get("code");
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/login-code/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "로그인하지 못했습니다. 새 코드로 다시 시도하세요");
      }
      window.location.replace("/");
    } catch (err) {
      setError(err.message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <input
        name="code"
        aria-label="로그인 코드"
        placeholder="ABCD-2345"
        required
        maxLength={12}
        autoComplete="one-time-code"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        className={`${styles.input} ${styles.codeInput}`}
      />
      <button type="submit" disabled={pending} className={styles.button}>
        {pending ? "확인 중…" : "코드로 로그인"}
      </button>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
