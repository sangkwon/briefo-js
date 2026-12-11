import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Vercel Runtime Cache 모킹: 키별 Map
const remote = new Map();
const runtime = {
  get: vi.fn(async (k) => (remote.has(k) ? remote.get(k) : null)),
  set: vi.fn(async (k, v) => {
    remote.set(k, v);
  }),
};
const getCache = vi.fn(() => runtime);
vi.mock("@vercel/functions", () => ({ getCache: (...a) => getCache(...a) }));

const { cached, __clearCache } = await import("@/lib/cache");

const ok = (v) => vi.fn(async () => v);
const fail = (msg = "boom") => vi.fn(async () => Promise.reject(new Error(msg)));

beforeEach(() => {
  __clearCache();
  remote.clear();
  runtime.get.mockClear();
  runtime.set.mockClear();
  getCache.mockClear();
  getCache.mockImplementation(() => runtime);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("메모리 캐시 (Vercel 밖)", () => {
  beforeEach(() => vi.stubEnv("VERCEL", ""));

  it("TTL 안에서는 다시 부르지 않고, getCache도 쓰지 않는다", async () => {
    const fn = ok({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(getCache).not.toHaveBeenCalled();
  });

  it("동시 요청은 한 번만 실행", async () => {
    const fn = ok({ price: 1 });
    const [a, b] = await Promise.all([cached("a", 60_000, fn), cached("a", 60_000, fn)]);
    expect(a).toBe(b);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("TTL이 지나면 다시 부르고, 실패하면 직전 값을 stale로", async () => {
    vi.useFakeTimers();
    await cached("a", 1000, ok({ price: 1 }));
    vi.advanceTimersByTime(1500);
    expect(await cached("a", 1000, fail())).toEqual({ price: 1, stale: true });
  });

  it("직전 값이 없으면 실패를 그대로 던진다", async () => {
    await expect(cached("a", 1000, fail("nope"))).rejects.toThrow("nope");
    expect(await cached("a", 1000, ok({ price: 2 }))).toEqual({ price: 2 });
  });

  it("호출 시점의 TTL로 신선도를 판단한다 (장외에 늘린 TTL)", async () => {
    vi.useFakeTimers();
    const fn = ok({ price: 1 });
    await cached("a", 60_000, fn);
    vi.advanceTimersByTime(5 * 60_000);
    await cached("a", 30 * 60_000, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    await cached("a", 60_000, fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe("Runtime Cache (Vercel)", () => {
  beforeEach(() => vi.stubEnv("VERCEL", "1"));

  it("가져온 값을 briefo: 접두사 키로 저장, ttl은 초 단위(+여유)", async () => {
    await cached("kr-q:005930", 60_000, ok({ price: 1 }));
    expect(runtime.set).toHaveBeenCalledTimes(1);
    const [key, entry, opts] = runtime.set.mock.calls[0];
    expect(key).toBe("briefo:kr-q:005930");
    expect(entry.value).toEqual({ price: 1 });
    expect(typeof entry.at).toBe("number");
    expect(opts.ttl).toBe(60 + 3600);
    expect(Number.isInteger(opts.ttl)).toBe(true);
  });

  it("다른 인스턴스가 저장한 신선한 값이 있으면 KIS를 부르지 않는다", async () => {
    remote.set("briefo:a", { at: Date.now() - 10_000, value: { price: 7 } });
    const fn = ok({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 7 });
    expect(fn).not.toHaveBeenCalled();
    expect(runtime.set).not.toHaveBeenCalled();
    // 메모리에도 올라가서 다음 호출은 Runtime Cache를 읽지 않는다
    runtime.get.mockClear();
    expect(await cached("a", 60_000, fn)).toEqual({ price: 7 });
    expect(runtime.get).not.toHaveBeenCalled();
  });

  it("공유 값도 원래 가져온 시각 기준으로 만료", async () => {
    remote.set("briefo:a", { at: Date.now() - 70_000, value: { price: 7 } });
    const fn = ok({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(remote.get("briefo:a").value).toEqual({ price: 1 });
  });

  it("KIS 실패 시 오래된 공유 값을 stale로 (새 인스턴스)", async () => {
    remote.set("briefo:a", { at: Date.now() - 70_000, value: { price: 7 } });
    expect(await cached("a", 60_000, fail())).toEqual({ price: 7, stale: true });
    expect(runtime.set).not.toHaveBeenCalled();
  });

  it("이상한 공유 값은 무시", async () => {
    remote.set("briefo:a", "garbage");
    expect(await cached("a", 60_000, ok({ price: 1 }))).toEqual({ price: 1 });
  });

  it("get/set이 실패해도 메모리 캐시로 동작하고 로그만 남긴다", async () => {
    runtime.get.mockRejectedValueOnce(new Error("get down"));
    runtime.set.mockRejectedValueOnce(new Error("set down"));
    const fn = ok({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalled();
  });

  it("getCache가 던지면 메모리 캐시만 쓴다", async () => {
    getCache.mockImplementation(() => {
      throw new Error("no cache");
    });
    const fn = ok({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(await cached("a", 60_000, fn)).toEqual({ price: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(getCache).toHaveBeenCalledTimes(1);
  });

  it("동시 요청은 Runtime Cache도 한 번만 읽고 쓴다", async () => {
    const fn = ok({ price: 1 });
    await Promise.all([cached("a", 60_000, fn), cached("a", 60_000, fn), cached("a", 60_000, fn)]);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(runtime.get).toHaveBeenCalledTimes(1);
    expect(runtime.set).toHaveBeenCalledTimes(1);
  });
});
