import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry";

// 브라우저 Sentry 초기화 (#27). 세션 리플레이는 쓰지 않는다.
Sentry.init(sentryOptions({
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
}));

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
