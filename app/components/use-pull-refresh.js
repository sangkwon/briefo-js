"use client";

import { useEffect, useRef, useState } from "react";
import { PULL_TRIGGER_PX, pullDistance } from "@/lib/pull-refresh";

/**
 * 홈화면 앱(독립 창)에서 맨 위를 당겨 새로고침. 당겨진 거리(px)를 준다.
 * iOS 홈화면 앱에는 기본 기능이 없어 직접 처리한다. 브라우저 탭은 기본 당겨서 새로고침과 겹치므로 건드리지 않는다.
 */
export function usePullRefresh(onRefresh) {
  const [pull, setPull] = useState(0);
  const callback = useRef(onRefresh);
  useEffect(() => {
    callback.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (!standalone) return;
    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "none"; // Android 설치 앱의 기본 당겨서 새로고침과 겹치지 않게

    let start = null;
    let distance = 0;
    const move = (px) => {
      distance = px;
      setPull(px);
    };
    const onStart = (e) => {
      // 여러 손가락, 스크롤이 내려간 상태, 열린 창 안에서는 당기기로 보지 않는다
      const usable = e.touches.length === 1 && window.scrollY <= 0 && !document.querySelector('[aria-modal="true"]');
      start = usable ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      if (distance) move(0);
    };
    const onMove = (e) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!dx && !dy) return;
      const next = pullDistance(dx, dy);
      if (next > 0 && e.cancelable) e.preventDefault();
      // 처음부터 위나 옆으로 움직였으면 일반 스크롤이다
      if (!next && !distance) start = null;
      else move(next);
    };
    const onEnd = () => {
      const refresh = start && distance >= PULL_TRIGGER_PX;
      start = null;
      move(0);
      if (refresh) callback.current();
    };
    const onCancel = () => {
      start = null;
      move(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onCancel);
    return () => {
      root.style.overscrollBehaviorY = previous;
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onCancel);
    };
  }, []);

  return pull;
}
