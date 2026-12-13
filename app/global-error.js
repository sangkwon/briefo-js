"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// 루트 레이아웃까지 깨진 렌더링 에러를 Sentry로 보내고 최소 화면을 보여준다 (#27)
export default function GlobalError({ error, reset }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ko">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <h2>문제가 발생했습니다</h2>
        <p>잠시 후 다시 시도해 주세요.</p>
        <button type="button" onClick={() => reset()}>다시 시도</button>
      </body>
    </html>
  );
}
