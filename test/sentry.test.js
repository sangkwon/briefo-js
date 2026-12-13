import { describe, expect, it } from "vitest";
import { sentryOptions } from "@/lib/sentry";

describe("sentryOptions", () => {
  it("DSN이 없으면 끈다", () => {
    const o = sentryOptions({});
    expect(o.enabled).toBe(false);
    expect(o.environment).toBe("development");
    expect(o.sendDefaultPii).toBe(false);
  });

  it("DSN과 Vercel 환경을 반영한다", () => {
    const o = sentryOptions({ NEXT_PUBLIC_SENTRY_DSN: "https://k@o1.ingest.sentry.io/1", VERCEL_ENV: "production" });
    expect(o.enabled).toBe(true);
    expect(o.dsn).toBe("https://k@o1.ingest.sentry.io/1");
    expect(o.environment).toBe("production");
    expect(o.tracesSampleRate).toBe(0.1);
  });

  it("브라우저에서는 NEXT_PUBLIC_VERCEL_ENV를 쓴다", () => {
    expect(sentryOptions({ NEXT_PUBLIC_VERCEL_ENV: "preview" }).environment).toBe("preview");
  });

  it("샘플링 비율은 0~1만 받는다", () => {
    expect(sentryOptions({ NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: "0" }).tracesSampleRate).toBe(0);
    expect(sentryOptions({ NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: "0.5" }).tracesSampleRate).toBe(0.5);
    expect(sentryOptions({ NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: "2" }).tracesSampleRate).toBe(0.1);
    expect(sentryOptions({ NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: "abc" }).tracesSampleRate).toBe(0.1);
  });
});
