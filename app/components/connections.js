"use client";

import { useEffect, useState } from "react";
import DeviceConnect, { fetchDevices } from "./device-connect";
import SwiftBarSettings from "./swiftbar-settings";
import styles from "./dashboard.module.css";

/** [연동] 창: 메뉴바, 아이폰, 안드로이드 위젯 중에서 고른다 */
export default function Connections({ onClose }) {
  const [view, setView] = useState("menu");
  const back = () => setView("menu");
  if (view === "menubar") return <SwiftBarSettings onBack={back} onClose={onClose} />;
  if (view === "iphone" || view === "android") return <DeviceConnect kind={view} onBack={back} onClose={onClose} />;
  return <Menu onSelect={setView} onClose={onClose} />;
}

function Menu({ onSelect, onClose }) {
  const [menubar, setMenubar] = useState("확인 중…");
  const [iphone, setIphone] = useState("확인 중…");
  const [android, setAndroid] = useState("확인 중…");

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
    for (const [kind, setStatus] of [["iphone", setIphone], ["android", setAndroid]]) {
      fetchDevices(kind)
        .then((devices) => active && setStatus(devices.length ? `${devices.length}대 연결됨` : "연결된 기기 없음"))
        .catch(() => active && setStatus("상태를 확인하지 못했습니다"));
    }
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
          <button className={styles.linkItem} onClick={() => onSelect("android")}>
            <span className={styles.linkName}>안드로이드 위젯</span>
            <span className={styles.linkStatus}>{android}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
