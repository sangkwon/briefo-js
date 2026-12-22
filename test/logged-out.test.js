import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getClaims, createServerClient, marketSections } = vi.hoisted(() => ({
  getClaims: vi.fn(),
  createServerClient: vi.fn(),
  marketSections: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/supabase/env", () => ({
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test",
  supabaseConfigured: () => true,
}));
vi.mock("@/lib/market", () => ({ marketSections }));
vi.mock("next/cache", () => ({ io: async () => {} }));

const { updateSession } = await import("@/lib/supabase/proxy");
const { GET } = await import("@/app/api/market/route");

const visit = (path) => updateSession(new NextRequest(`http://localhost:3000${path}`));

beforeEach(() => {
  vi.clearAllMocks();
  createServerClient.mockReturnValue({ auth: { getClaims } });
  getClaims.mockResolvedValue({ data: null });
});

describe("로그아웃 상태 페이지 접근 (#42)", () => {
  it("대시보드(/)와 로그인 화면은 그대로 연다", async () => {
    for (const path of ["/", "/?ref=x", "/login"]) {
      expect((await visit(path)).headers.get("location")).toBeNull();
    }
  });

  it("그 밖의 페이지는 /login 으로 보낸다", async () => {
    const res = await visit("/settings?x=1");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("로그인 상태면 다른 페이지도 연다", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    expect((await visit("/settings")).headers.get("location")).toBeNull();
  });

  it("공개 시세 API에서는 세션을 읽거나 갱신하지 않는다", async () => {
    await visit("/api/plain?lite=1");
    await visit("/api/market");
    expect(createServerClient).not.toHaveBeenCalled();
    await visit("/api/quotes");
    expect(createServerClient).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/market", () => {
  it("로그인 없이 공용 섹션만 공개 캐시로 준다", async () => {
    marketSections.mockResolvedValue({ krIndexes: [{ id: "KOSPI" }], usIndexes: [], macros: [] });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(Object.keys(await res.json()).sort()).toEqual(["asOf", "krIndexes", "macros", "usIndexes"]);
    expect(res.headers.get("cache-control")).toBe("public, max-age=30");
    expect(res.headers.get("vercel-cdn-cache-control")).toBe("max-age=30, stale-while-revalidate=60");
  });
});
