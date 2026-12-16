import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSwiftbarToken, hashSwiftbarToken } from "@/lib/swiftbar-token";

const { adminClientMock, getUserMock, plainDataMock } = vi.hoisted(() => ({
  adminClientMock: vi.fn(),
  getUserMock: vi.fn(),
  plainDataMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ adminClient: adminClientMock }));
vi.mock("@/lib/supabase/server", () => ({ getUser: getUserMock }));
vi.mock("@/lib/market", () => ({ plainData: plainDataMock }));

const tokenApi = await import("@/app/api/swiftbar-token/route");
const menubarApi = await import("@/app/api/menubar/route");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SwiftBar token API", () => {
  it("requires a logged-in dashboard user", async () => {
    getUserMock.mockResolvedValue(null);

    const response = await tokenApi.POST();

    expect(response.status).toBe(401);
    expect(adminClientMock).not.toHaveBeenCalled();
  });

  it("returns a newly generated token while persisting only its hash", async () => {
    getUserMock.mockResolvedValue({ id: "user-1" });
    const upsert = vi.fn().mockResolvedValue({ error: null });
    adminClientMock.mockReturnValue({ from: vi.fn(() => ({ upsert })) });

    const response = await tokenApi.POST();
    const body = await response.json();
    const [row, options] = upsert.mock.calls[0];

    expect(response.status).toBe(200);
    expect(body.token).toMatch(/^brf_[A-Za-z0-9_-]{43}$/);
    expect(row).toEqual({
      user_id: "user-1",
      token_hash: hashSwiftbarToken(body.token),
      created_at: body.createdAt,
    });
    expect(row).not.toHaveProperty("token");
    expect(options).toEqual({ onConflict: "user_id" });
  });

  it("reports token status without returning the secret", async () => {
    getUserMock.mockResolvedValue({ id: "user-1" });
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn().mockResolvedValue({ data: { created_at: "2026-12-16T00:00:00.000Z" }, error: null }),
    };
    adminClientMock.mockReturnValue({ from: vi.fn(() => query) });

    const response = await tokenApi.GET();
    const body = await response.json();

    expect(body).toEqual({ configured: true, createdAt: "2026-12-16T00:00:00.000Z" });
    expect(body).not.toHaveProperty("token");
  });
});

describe("GET /api/menubar", () => {
  it("rejects a request without a valid bearer token", async () => {
    const response = await menubarApi.GET(new Request("https://briefo.test/api/menubar"));

    expect(response.status).toBe(401);
    expect(adminClientMock).not.toHaveBeenCalled();
  });

  it("rejects unknown tokens without querying the watchlist", async () => {
    const token = createSwiftbarToken();
    const tokenQuery = {
      select: vi.fn(() => tokenQuery),
      eq: vi.fn(() => tokenQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    const from = vi.fn(() => tokenQuery);
    adminClientMock.mockReturnValue({ from });

    const response = await menubarApi.GET(
      new Request("https://briefo.test/api/menubar", {
        headers: { authorization: `Bearer ${token}` },
      }),
    );

    expect(response.status).toBe(401);
    expect(tokenQuery.eq).toHaveBeenCalledWith("token_hash", hashSwiftbarToken(token));
    expect(from).toHaveBeenCalledTimes(1);
    expect(plainDataMock).not.toHaveBeenCalled();
  });

  it("always loads domestic and US watchlists, excludes macros, and returns a private response", async () => {
    const token = createSwiftbarToken();
    const tokenQuery = {
      select: vi.fn(() => tokenQuery),
      eq: vi.fn(() => tokenQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: { user_id: "user-1" }, error: null }),
    };
    const watchlistQuery = {
      select: vi.fn(() => watchlistQuery),
      eq: vi.fn(() => watchlistQuery),
      order: vi.fn(() => watchlistQuery),
    };
    const from = vi.fn((table) => (table === "swiftbar_tokens" ? tokenQuery : watchlistQuery));
    adminClientMock.mockReturnValue({ from });
    watchlistQuery.order.mockReturnValueOnce(watchlistQuery).mockResolvedValue({ data: [], error: null });
    plainDataMock.mockResolvedValue({
      asOf: "2026-12-16T00:00:00.000Z",
      krIndexes: [{ section: "KR_INDEX", name: "KOSPI", symbol: "0001", price: 2500, change: 10, changePct: 0.4, source: "kis" }],
      krStocks: [{ section: "KR_STOCK", name: "삼성전자", symbol: "005930", price: 70000, change: 500, changePct: 0.72, source: "kis" }],
      usIndexes: [
        { id: "SPX", section: "US_INDEX", name: "S&P 500", symbol: "^GSPC", price: 6000, change: 10, changePct: 0.17, source: "kis" },
        { id: "NDX", section: "US_INDEX", name: "나스닥 100", symbol: "^NDX", price: 20000, change: 50, changePct: 0.25, source: "kis" },
        { id: "DJI", section: "US_INDEX", name: "다우존스", symbol: "^DJI", price: 40000, change: 100, changePct: 0.25, source: "yahoo" },
        { id: "SOX", section: "US_INDEX", name: "필라델피아 반도체", symbol: "^SOX", price: 5000, change: 20, changePct: 0.4, source: "yahoo" },
      ],
      usStocks: [{ section: "US_STOCK", name: "엔비디아", symbol: "NVDA", price: 150, change: 2, changePct: 1.35, source: "kis" }],
      macros: [],
    });

    const response = await menubarApi.GET(
      new Request("https://briefo.test/api/menubar", {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(plainDataMock).toHaveBeenCalledWith([], ["KR_INDEX", "KR_STOCK", "US_INDEX", "US_STOCK"]);
    expect(text).toContain("KR_INDEX|KOSPI");
    expect(text).toContain("KR_STOCK|삼성전자");
    expect(text).toContain("US_INDEX|S&P 500");
    expect(text).toContain("US_INDEX|나스닥 100");
    expect(text).toContain("US_INDEX|다우존스");
    expect(text).toContain("US_STOCK|엔비디아");
    expect(text).not.toContain("필라델피아 반도체");
    expect(text).not.toContain("MACRO");
  });
});
