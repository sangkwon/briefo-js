import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
};

// Sentry 빌드 설정 (#27). 소스맵 업로드는 SENTRY_AUTH_TOKEN·SENTRY_ORG·SENTRY_PROJECT가
// 모두 있을 때만 한다(Vercel 환경변수). 토큰은 저장소에 두지 않는다.
const uploadSourcemaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT,
);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  sourcemaps: {
    disable: !uploadSourcemaps,
    // 업로드한 브라우저 소스맵은 배포물에서 지워 원본 코드가 공개되지 않게
    deleteSourcemapsAfterUpload: true,
  },
});
