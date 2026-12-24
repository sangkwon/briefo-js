// 로그인이 필요한 API 라우트 (#66): quotes, watchlist, movers, symbols, briefing
// getUser·listWatchlist는 실제 코드를 쓰고 Supabase 클라이언트만 메모리 구현으로 바꾼다.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./fake-supabase";

const m = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  allSections: vi.fn(),
  getMoverReasons: vi.fn(),
  getBriefing: vi.fn(),
  geminiConfig: vi.fn(),
  findSymbols: vi.fn(),
  symbolIndex: vi.fn(),
  domesticSymbolInfo: vi.fn(),
  overseasSymbolInfo: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({ createServerClient: m.createServerClient }));
vi.mock("@/lib/supabase/env", () => ({
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test",
  supabaseConfigured: () => true,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("@sentry/nextjs", () => ({ captureException: m.captureException }));
vi.mock("@/lib/market", () => ({ allSections: m.allSections }));
vi.mock("@/lib/movers", () => ({ getMoverReasons: m.getMoverReasons }));
vi.mock("@/lib/briefing", () => ({ getBriefing: m.getBriefing }));
vi.mock("@/lib/gemini", () => ({ geminiConfig: m.geminiConfig }));
vi.mock("@/lib/symbols", () => ({ findSymbols: m.findSymbols, symbolIndex: m.symbolIndex }));
vi.mock("@/lib/kis/quotes", () => ({
  domesticSymbolInfo: m.domesticSymbolInfo,
  overseasSymbolInfo: m.overseasSymbolInfo,
}));

const quotes = await import("@/app/api/quotes/route");
const watchlist = await import("@/app/api/watchlist/route");
const parse = await import("@/app/api/watchlist/parse/route");
const movers = await import("@/app/api/movers/route");
const symbols = await import("@/app/api/symbols/route");
const briefing = await import("@/app/api/briefing/route");

const NO_STORE = "private, no-store";
const req = (path, method = "GET", body) =>
  new Request(`https://briefo.test${path}`, { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const symbolsOf = (rows) => rows.map((r) => r.symbol);

let db;
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = createFakeSupabase();
  // id 1~3은 user-a, 4~5는 user-b
  db.seed([
    { user_id: "user-a", market: "KR", symbol: "005930", name: "삼성전자", position: 2 },
    { user_id: "user-a", market: "US", symbol: "NVDA", name: "엔비디아", exchange: "NAS", position: 1 },
    { user_id: "user-a", market: "KR", symbol: "000660", name: "SK하이닉스", position: 3 },
    { user_id: "user-b", market: "US", symbol: "TSLA", name: "테슬라", exchange: "NAS", position: 1 },
    { user_id: "user-b", market: "KR", symbol: "035420", name: "NAVER", position: 2 },
  ]);
  m.createServerClient.mockReturnValue(db.client);
  m.geminiConfig.mockReturnValue({ apiKey: "test-key", model: "test-model" });
});

describe("비로그인", () => {
  it.each([
    ["GET /api/quotes", () => quotes.GET()],
    ["GET /api/watchlist", () => watchlist.GET()],
    ["POST /api/watchlist", () => watchlist.POST(req("/api/watchlist", "POST", { market: "KR", symbol: "035720" }))],
    ["PUT /api/watchlist", () => watchlist.PUT(req("/api/watchlist", "PUT", { ids: [2, 1] }))],
    ["DELETE /api/watchlist", () => watchlist.DELETE(req("/api/watchlist?id=1", "DELETE"))],
    ["GET /api/movers", () => movers.GET()],
    ["GET /api/symbols", () => symbols.GET(req("/api/symbols?q=apple"))],
    ["GET /api/briefing", () => briefing.GET()],
  ])("%s 는 401이고 아무 일도 하지 않는다", async (_name, call) => {
    const before = structuredClone(db.state.rows);
    const res = await call();
    expect(res.status).toBe(401);
    expect(Object.keys(await res.json())).toEqual(["error"]);
    expect(db.state.rows).toEqual(before);
    for (const fn of [m.allSections, m.getMoverReasons, m.getBriefing, m.findSymbols, m.symbolIndex, m.domesticSymbolInfo]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });
});

describe("GET /api/quotes", () => {
  it("본인 관심종목만 순서대로 시세를 조회하고 캐시하지 않는다", async () => {
    m.allSections.mockImplementation(async (w) => ({ stocks: symbolsOf(w) }));
    db.login("user-a");
    const a = await quotes.GET();
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe(NO_STORE);
    expect(await a.json()).toEqual({ stocks: ["NVDA", "005930", "000660"] });

    db.login("user-b");
    expect(await (await quotes.GET()).json()).toEqual({ stocks: ["TSLA", "035420"] });
  });
});

describe("/api/watchlist", () => {
  beforeEach(() => db.login("user-a"));

  it("GET: 본인 것만 position 순서로, user_id 없이", async () => {
    const rows = await (await watchlist.GET()).json();
    expect(symbolsOf(rows)).toEqual(["NVDA", "005930", "000660"]);
    expect(rows[0]).not.toHaveProperty("user_id");
  });

  it("POST: KIS 이름을 붙여 맨 뒤에 추가한다", async () => {
    m.domesticSymbolInfo.mockResolvedValue({ name: "카카오" });
    const res = await watchlist.POST(req("/api/watchlist", "POST", { market: "KR", symbol: " 035720 " }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ market: "KR", symbol: "035720", name: "카카오", position: 4 });
    expect(db.state.rows.at(-1).user_id).toBe("user-a");
  });

  it("POST: 미국 티커는 대문자로 바꾸고 거래소를 저장한다", async () => {
    m.overseasSymbolInfo.mockResolvedValue({ symbol: "AAPL", name: "애플", exchange: "NAS" });
    const res = await watchlist.POST(req("/api/watchlist", "POST", { market: "US", symbol: "aapl", name: "내 애플" }));
    expect(m.overseasSymbolInfo).toHaveBeenCalledWith("AAPL");
    expect(await res.json()).toMatchObject({ symbol: "AAPL", name: "내 애플", exchange: "NAS" });
  });

  it("POST: 본문에 다른 사용자의 user_id를 넣어도 본인 것으로 저장한다", async () => {
    m.domesticSymbolInfo.mockResolvedValue({ name: "카카오" });
    const res = await watchlist.POST(req("/api/watchlist", "POST", { market: "KR", symbol: "035720", user_id: "user-b" }));
    expect(res.status).toBe(201);
    expect(db.state.rows.at(-1)).toMatchObject({ symbol: "035720", user_id: "user-a" });
  });

  it("POST: 잘못된 입력은 KIS를 부르지 않고 400", async () => {
    for (const body of [{}, "{", "null", "1", { market: "JP", symbol: "7203" }, { market: "KR", symbol: "5930" }, { market: "US", symbol: "삼성" }]) {
      expect((await watchlist.POST(req("/api/watchlist", "POST", body))).status).toBe(400);
    }
    expect(m.domesticSymbolInfo).not.toHaveBeenCalled();
    expect(m.overseasSymbolInfo).not.toHaveBeenCalled();
  });

  it("POST: 없는 종목 404, KIS 장애 502, 중복 409", async () => {
    const add = (symbol) => watchlist.POST(req("/api/watchlist", "POST", { market: "KR", symbol }));
    m.domesticSymbolInfo.mockRejectedValueOnce(Object.assign(new Error("없음"), { code: "NOT_FOUND" }));
    expect((await add("999999")).status).toBe(404);
    m.domesticSymbolInfo.mockRejectedValueOnce(new Error("장애"));
    expect((await add("035720")).status).toBe(502);
    m.domesticSymbolInfo.mockResolvedValue({ name: "삼성전자" });
    expect((await add("005930")).status).toBe(409);
    expect(db.state.rows).toHaveLength(5);
  });

  it("PUT: ids 순서대로 정렬한다", async () => {
    expect((await watchlist.PUT(req("/api/watchlist", "PUT", { ids: [3, 1, 2] }))).status).toBe(204);
    expect(symbolsOf(await (await watchlist.GET()).json())).toEqual(["000660", "005930", "NVDA"]);
  });

  it("PUT: ids가 정수 배열이 아니면 400", async () => {
    for (const body of [{}, "{", "null", "1", { ids: "1,2" }, { ids: ["1"] }, { ids: [1.5] }]) {
      expect((await watchlist.PUT(req("/api/watchlist", "PUT", body))).status).toBe(400);
    }
  });

  it("DELETE: 본인 종목을 지운다", async () => {
    expect((await watchlist.DELETE(req("/api/watchlist?id=1", "DELETE"))).status).toBe(204);
    expect(symbolsOf(await (await watchlist.GET()).json())).toEqual(["NVDA", "000660"]);
  });

  it("DELETE: id가 없거나 양의 정수가 아니면 400", async () => {
    for (const q of ["", "?id=", "?id=abc", "?id=0", "?id=-1", "?id=1.5"]) {
      expect((await watchlist.DELETE(req(`/api/watchlist${q}`, "DELETE"))).status).toBe(400);
    }
    expect(db.state.rows).toHaveLength(5);
  });

  it("타인 종목의 id로 정렬·삭제해도 바뀌지 않는다", async () => {
    const others = () => structuredClone(db.state.rows.filter((r) => r.user_id === "user-b"));
    const before = others();
    await watchlist.PUT(req("/api/watchlist", "PUT", { ids: [5, 4] }));
    await watchlist.DELETE(req("/api/watchlist?id=4", "DELETE"));
    expect(others()).toEqual(before);
  });
});

describe("POST /api/watchlist/parse", () => {
  it("본문에 문장이 없으면 400", async () => {
    db.login("user-a");
    for (const body of [{}, "{", "null", { text: " " }]) {
      expect((await parse.POST(req("/api/watchlist/parse", "POST", body))).status).toBe(400);
    }
  });
});

describe.each([
  ["movers", () => movers.GET(), m.getMoverReasons, { reasons: { "US:NVDA": "실적" } }],
  ["briefing", () => briefing.GET(), m.getBriefing, { mode: "kr", label: "한국 브리핑", text: "요약" }],
])("GET /api/%s", (area, call, generate, result) => {
  beforeEach(() => db.login("user-a"));

  it("본인 관심종목으로 만들고 캐시하지 않는다", async () => {
    generate.mockResolvedValue(result);
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    expect(await res.json()).toEqual({ enabled: true, ...result });
    expect(symbolsOf(generate.mock.calls[0][0])).toEqual(["NVDA", "005930", "000660"]);
  });

  it("Gemini 키가 없으면 enabled: false", async () => {
    m.geminiConfig.mockReturnValue({ apiKey: "" });
    const res = await call();
    expect(await res.json()).toEqual({ enabled: false });
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    expect(generate).not.toHaveBeenCalled();
  });

  it("실패하면 502를 주고 Sentry로 보낸다", async () => {
    const error = new Error("생성 실패");
    generate.mockRejectedValue(error);
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    expect(await res.json()).toEqual({ enabled: true, error: "생성 실패" });
    expect(m.captureException).toHaveBeenCalledWith(error, { tags: { area } });
  });
});

describe("GET /api/symbols", () => {
  beforeEach(() => db.login("user-a"));

  it("검색어를 다듬어 10개까지 찾고 브라우저에만 60초 캐시한다", async () => {
    m.findSymbols.mockResolvedValue([{ market: "US", symbol: "AAPL", name: "애플" }]);
    const res = await symbols.GET(req(`/api/symbols?q=${encodeURIComponent(" apple ")}`));
    expect(m.findSymbols).toHaveBeenCalledWith("apple", 10);
    expect(await res.json()).toHaveLength(1);
    expect(res.headers.get("cache-control")).toBe("private, max-age=60");
    await symbols.GET(req(`/api/symbols?q=${"a".repeat(80)}`));
    expect(m.findSymbols).toHaveBeenLastCalledWith("a".repeat(50), 10);
  });

  it("검색어가 없으면 색인만 미리 불러온다", async () => {
    const res = await symbols.GET(req("/api/symbols"));
    expect(await res.json()).toEqual([]);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    expect(m.symbolIndex).toHaveBeenCalledTimes(1);
    expect(m.findSymbols).not.toHaveBeenCalled();
  });

  it("목록을 못 불러오면 502를 주고 Sentry로 보낸다", async () => {
    m.findSymbols.mockRejectedValue(new Error("다운로드 실패"));
    const res = await symbols.GET(req("/api/symbols?q=a"));
    expect(res.status).toBe(502);
    expect(m.captureException).toHaveBeenCalledTimes(1);
  });
});
