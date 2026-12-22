import Link from "next/link";
import styles from "./dashboard.module.css";

/** 로그아웃 상태에서 로그인이 필요한 메뉴를 눌렀을 때의 안내 창 (#42) */
export default function LoginRequired({ feature, onClose }) {
  return (
    <div className={styles.overlay} onClick={onClose}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-required-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <h2 id="login-required-title">{feature}</h2>
          <button className={styles.btnGhost} onClick={onClose}>
            닫기
          </button>
        </div>
        <p>로그인이 필요한 기능입니다.</p>
        <div className={styles.tokenActions}>
          <Link className={styles.btn} href="/login">
            로그인
          </Link>
        </div>
      </section>
    </div>
  );
}
