import * as Sentry from "@sentry/nextjs";

// 서버 인스턴스가 뜰 때 런타임에 맞는 Sentry 초기화 (#27)
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

// 라우트 핸들러·서버 컴포넌트·proxy에서 처리되지 않은 에러를 Sentry로
export const onRequestError = Sentry.captureRequestError;
