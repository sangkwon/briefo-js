"use client";

import { useActionState } from "react";
import { sendLoginLink } from "./actions";
import styles from "./login.module.css";

export default function LoginForm({ linkError }) {
  const [state, action, pending] = useActionState(sendLoginLink, {});
  if (state.sent) {
    return (
      <p className={styles.note}>
        <b>{state.sent}</b> 으로 로그인 링크를 보냈습니다. 메일의 링크를 이 브라우저에서 열어 주세요.
      </p>
    );
  }
  return (
    <form action={action} className={styles.form}>
      <input name="email" type="email" placeholder="you@example.com" required autoComplete="email" className={styles.input} />
      <button type="submit" disabled={pending} className={styles.button}>
        {pending ? "보내는 중…" : "로그인 링크 받기"}
      </button>
      {(state.error || linkError) && <p className={styles.error}>{state.error || "링크가 만료되었거나 다른 브라우저에서 열었습니다. 다시 요청하세요."}</p>}
    </form>
  );
}
