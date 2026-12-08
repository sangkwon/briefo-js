import { describe, it, expect, beforeEach, vi } from "vitest";
import { kisGet, getAccessToken, setTokenStore, __resetForTest } from "@/lib/kis/client";

const json = (body, init = {}) => new Response(JSON.stringify(body), { status: 200, ...init });

beforeEach(() => {
  __resetForTest();
  process.env.KIS_APP_KEY = "k";
  process.env.KIS_APP_SECRET = "s";
  vi.restoreAllMocks();
});

describe("KIS client", () => {
  it("토큰은 한 번만 발급하고 재사용", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/oauth2/tokenP")) return json({ access_token: "T1", expires_in: 86400 });
      return json({ rt_cd: "0", output: { ok: 1 } });
    });
    await Promise.all([kisGet("/a", "TR1", {}), kisGet("/b", "TR2", {})]);
    const tokenCalls = fetchMock.mock.calls.filter(([u]) => String(u).endsWith("/oauth2/tokenP"));
    expect(tokenCalls).toHaveLength(1);
    const [, init] = fetchMock.mock.calls.find(([u]) => String(u).includes("/a?"));
    expect(init.headers.authorization).toBe("Bearer T1");
    expect(init.headers.tr_id).toBe("TR1");
  });

  it("외부 저장소에 유효한 토큰이 있으면 발급하지 않음", async () => {
    setTokenStore({ get: async () => ({ token: "STORED", expiresAt: Date.now() + 3600e3 }), set: async () => {} });
    const fetchMock = vi.spyOn(globalThis, "fetch");
    expect(await getAccessToken()).toBe("STORED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("EGW00201(호출 초과)은 재시도", async () => {
    let n = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/oauth2/tokenP")) return json({ access_token: "T", expires_in: 86400 });
      n++;
      return n === 1 ? json({ rt_cd: "1", msg_cd: "EGW00201", msg1: "초당 거래건수 초과" }, { status: 500 }) : json({ rt_cd: "0", output: { v: 1 } });
    });
    const body = await kisGet("/x", "TR", {});
    expect(body.output.v).toBe(1);
    expect(n).toBe(2);
  });

  it("rt_cd != 0 이면 KisError", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/oauth2/tokenP")) return json({ access_token: "T", expires_in: 86400 });
      return json({ rt_cd: "1", msg_cd: "E1", msg1: "잘못된 종목" });
    });
    await expect(kisGet("/x", "TR", {})).rejects.toMatchObject({ name: "KisError", code: "E1" });
  });

  it("자격 증명이 없으면 NO_CREDENTIALS", async () => {
    delete process.env.KIS_APP_KEY;
    await expect(kisGet("/x", "TR", {})).rejects.toMatchObject({ code: "NO_CREDENTIALS" });
  });
});

describe("속도 제한", () => {
  it("호출 간격을 고르게 벌린다", async () => {
    const times = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/oauth2/tokenP")) return json({ access_token: "T", expires_in: 86400 });
      times.push(Date.now());
      return json({ rt_cd: "0", output: {} });
    });
    await Promise.all([1, 2, 3, 4].map((i) => kisGet(`/p${i}`, "TR", {})));
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(100);
  });
});
