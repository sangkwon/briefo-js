// Sentry 공통 설정 (#27). 서버·엣지·브라우저 초기화가 함께 쓴다.
// DSN은 환경변수로만 주입하고, 없으면(로컬·CI) Sentry를 끈다.

/** env: process.env 형태. Sentry.init에 넘길 옵션 */
export function sentryOptions(env = process.env) {
  const dsn = env.NEXT_PUBLIC_SENTRY_DSN || "";
  return {
    dsn,
    enabled: Boolean(dsn),
    // production / preview / development. 브라우저에서는 NEXT_PUBLIC_VERCEL_ENV(Vercel 자동 노출)를 쓴다
    environment: env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "development",
    // release는 SDK가 빌드 시 VERCEL_GIT_COMMIT_SHA로 자동 지정한다
    tracesSampleRate: sampleRate(env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE, 0.1),
    // 이메일·IP·쿠키 같은 개인정보는 보내지 않는다
    sendDefaultPii: false,
  };
}

function sampleRate(value, fallback) {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : fallback;
}
