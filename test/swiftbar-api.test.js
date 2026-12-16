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
    const response = await menubarApi.GET(new Request("https://briefo.test/api/menubar?market=KR"));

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
      new Request("https://briefo.test/api/menubar?market=KR", {
        headers: { authorization: `Bearer ${token}` },
      }),
    );

    expect(response.status).toBe(401);
    expect(tokenQuery.eq).toHaveBeenCalledWith("token_hash", hashSwiftbarToken(token));
    expect(from).toHaveBeenCalledTimes(1);
    expect(plainDataMock).not.toHaveBeenCalled();
  });

  it.each([
    ["KR", ["KR_INDEX", "KR_STOCK"]],
    ["US", ["US_INDEX", "US_STOCK"]],
  ])("loads only %s data and returns a private, uncached response", async (market, sections) => {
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
      krIndexes: [],
      krStocks: [],
      usIndexes: [],
      usStocks: [],
      macros: [],
    });

    const response = await menubarApi.GET(
      new Request(`https://briefo.test/api/menubar?market=${market}`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(plainDataMock).toHaveBeenCalledWith([], sections);
  });
});
