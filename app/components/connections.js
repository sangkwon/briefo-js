"use client";

import { useEffect, useState } from "react";
import IphoneLogin, { fetchDevices } from "./iphone-login";
import SwiftBarSettings from "./swiftbar-settings";
import styles from "./dashboard.module.css";

/** [연동] 창: 메뉴바와 아이폰 중에서 고른다 */
export default function Connections({ onClose }) {
  const [view, setView] = useState("menu");
  const back = () => setView("menu");
  if (view === "menubar") return <SwiftBarSettings onBack={back} onClose={onClose} />;
  if (view === "iphone") return <IphoneLogin onBack={back} onClose={onClose} />;
  return <Menu onSelect={setView} onClose={onClose} />;
}

function Menu({ onSelect, onClose }) {
  const [menubar, setMenubar] = useState("확인 중…");
  const [iphone, setIphone] = useState("확인 중…");

  useEffect(() => {
    let active = true;
    fetch("/api/swiftbar-token", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { configured, createdAt } = await res.json();
        if (!active) return;
        setMenubar(
          configured
            ? `연동됨${createdAt ? ` · ${new Date(createdAt).toLocaleDateString("ko-KR")} 발급` : ""}`
            : "연동 안 됨",
        );
      })
      .catch(() => active && setMenubar("상태를 확인하지 못했습니다"));
    fetchDevices()
      .then((devices) => active && setIphone(devices.length ? `${devices.length}대 연결됨` : "연결된 기기 없음"))
      .catch(() => active && setIphone("상태를 확인하지 못했습니다"));
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="connections-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <h2 id="connections-title">연동</h2>
          <button className={styles.btnGhost} onClick={onClose}>
            닫기
          </button>
        </div>
        <div className={styles.linkList}>
          <button className={styles.linkItem} onClick={() => onSelect("menubar")}>
            <span className={styles.linkName}>macOS 메뉴바</span>
            <span className={styles.linkStatus}>{menubar}</span>
          </button>
          <button className={styles.linkItem} onClick={() => onSelect("iphone")}>
            <span className={styles.linkName}>아이폰</span>
            <span className={styles.linkStatus}>{iphone}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
