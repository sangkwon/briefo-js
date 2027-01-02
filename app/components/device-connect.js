"use client";

import { useEffect, useState } from "react";
import styles from "./dashboard.module.css";

const formatDate = (iso) =>
  new Date(iso).toLocaleString("ko-KR", { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

// 일회용 코드로 연결하는 기기 종류. 코드는 같고(/api/login-code) 기기 목록과 안내만 다르다.
const KINDS = {
  // 홈화면 앱 로그인 (#80)
  iphone: {
    title: "아이폰 연결",
    api: "/api/login-devices",
    help: "아이폰 홈화면의 Briefo 앱에서 로그인 화면을 열고 아래 코드를 입력하세요.",
    warning: "이 코드를 입력한 기기는 내 계정으로 로그인됩니다.",
    revoked: "최대 1시간 안에 그 기기에서 로그아웃됩니다.",
    empty: "아직 없습니다. 이 목록이 생기기 전에 연결한 기기는 다시 연결해야 나타납니다.",
  },
  // 홈 화면 위젯 (#82)
  android: {
    title: "안드로이드 위젯 연결",
    api: "/api/widget-devices",
    help: "안드로이드의 Briefo 앱을 열고 아래 코드를 입력하세요.",
    warning: "이 코드를 입력한 기기에서 내 관심종목을 볼 수 있습니다.",
    revoked: "그 기기의 위젯에서는 더 이상 시세를 가져오지 못합니다.",
    empty: "아직 없습니다.",
  },
};

/** 일회용 코드로 연결한 내 기기 목록 */
export async function fetchDevices(kind) {
  const res = await fetch(KINDS[kind].api, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body.devices;
}

/** 기기에 입력할 일회용 코드 발급과 연결된 기기 목록. kind: iphone | android */
export default function DeviceConnect({ kind, onBack, onClose }) {
  const text = KINDS[kind];
  const [issued, setIssued] = useState(null); // { code, until }
  const [left, setLeft] = useState(0); // 남은 초
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [devices, setDevices] = useState(null); // null: 불러오는 중

  useEffect(() => {
    let active = true;
    const load = () =>
      fetchDevices(kind)
        .then((list) => active && setDevices(list))
        .catch((e) => active && setError(`기기 목록을 불러오지 못했습니다: ${e.message}`));
    load();
    // 코드를 보여주는 동안에는 새로 연결된 기기가 바로 나타나게 다시 읽는다
    const timer = issued ? setInterval(load, 5000) : null;
    const stop = issued ? setTimeout(() => clearInterval(timer), issued.until - Date.now()) : null;
    return () => {
      active = false;
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [issued, kind]);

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

  async function disconnect(device) {
    if (!window.confirm(`${device.name}(${formatDate(device.connectedAt)} 연결)의 연결을 해제할까요? ${text.revoked}`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${text.api}?id=${encodeURIComponent(device.id)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setDevices((list) => list.filter((d) => d.id !== device.id));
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
        aria-labelledby="device-connect-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <h2 id="device-connect-title">{text.title}</h2>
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
          {text.help} 코드는 5분 동안 한 번만 쓸 수 있습니다.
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
        <p className={styles.tokenHelp}>{text.warning} 다른 사람에게 알려주지 마세요.</p>
        {error && (
          <p className={styles.tokenError} role="alert">
            {error}
          </p>
        )}

        <div className={styles.tokenActions}>
          <button className={styles.btn} onClick={createCode} disabled={busy}>
            {busy ? "처리 중…" : issued ? "새 코드 만들기" : "코드 만들기"}
          </button>
        </div>

        <h3 className={styles.deviceTitle}>연결된 기기{devices?.length ? ` ${devices.length}대` : ""}</h3>
        {!devices && !error && <p className={styles.tokenHelp}>불러오는 중…</p>}
        {devices?.length === 0 && (
          <p className={styles.tokenHelp}>{text.empty}</p>
        )}
        {devices?.length > 0 && (
          <ul className={styles.list}>
            {devices.map((d) => (
              <li key={d.id} className={styles.listItem}>
                <span>{d.name}</span>
                <span className={`${styles.deviceDate} num`}>{formatDate(d.connectedAt)} 연결</span>
                {d.current ? (
                  <span className={styles.badge}>이 기기</span>
                ) : (
                  <button className={styles.btnGhost} onClick={() => disconnect(d)} disabled={busy}>
                    해제
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
