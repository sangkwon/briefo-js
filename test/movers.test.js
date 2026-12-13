import { describe, it, expect, vi, beforeEach } from "vitest";

const plainData = vi.fn();
vi.mock("@/lib/market", () => ({ plainData: (...a) => plainData(...a), krActive: () => true }));
vi.mock("@/lib/format", () => ({ plainText: () => "DATA\n" }));

const { pickMovers, moversPrompt, toReasonMap, getMoverReasons } = await import("@/lib/movers");
const { __clearCache } = await import("@/lib/cache");

const card = (id, changePct, extra = {}) => ({ id, name: id, symbol: id.split(":")[1], changePct, ...extra });
const data = (krStocks, usStocks = []) => ({ asOf: "2026-12-14T04:05:00.000Z", krStocks, usStocks });
const reply = (items) =>
  vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(items) }] } }] }) }));
const config = { apiKey: "k", model: "m" };

beforeEach(() => {
  __clearCache();
  plainData.mockReset();
});

describe("pickMovers", () => {
  it("±3% 이상, 에러 없는 국내·해외 관심종목만", () => {
    const d = data([card("KR:1", 3), card("KR:2", -5.8), card("KR:3", 2.99), card("KR:4", null), card("KR:5", 9, { error: "x" })], [card("US:A", -3.1)]);
    expect(pickMovers(d).map((c) => c.id)).toEqual(["KR:1", "KR:2", "US:A"]);
  });
});

describe("moversPrompt", () => {
  it("id와 등락률을 담는다", () => {
    const p = moversPrompt("DATA", [card("KR:000660", -5.84), card("US:NVDA", 3.2)]);
    expect(p).toContain("id=KR:000660");
    expect(p).toContain("-5.84%");
    expect(p).toContain("+3.2%");
    expect(p).toContain("DATA");
  });
});

describe("toReasonMap", () => {
  it("요청한 id만, 빈 문장은 버린다", () => {
    const m = toReasonMap(
      [{ id: "KR:1", reason: " 이유 " }, { id: "KR:9", reason: "x" }, { id: "KR:2", reason: "" }],
      [card("KR:1", 4), card("KR:2", 4)],
    );
    expect(m).toEqual({ "KR:1": "이유" });
    expect(toReasonMap(null, [])).toEqual({});
  });
});

describe("getMoverReasons", () => {
  it("움직인 종목이 없으면 Gemini를 부르지 않는다", async () => {
    plainData.mockResolvedValue(data([card("KR:1", 1)]));
    const fetchImpl = vi.fn();
    const r = await getMoverReasons([], { config, fetchImpl });
    expect(r.reasons).toEqual({});
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("한 번에 묶어 생성하고, 같은 구성이면 캐시를 쓴다", async () => {
    plainData.mockResolvedValue(data([card("KR:1", 4), card("KR:2", -6)]));
    const fetchImpl = reply([
      { id: "KR:1", reason: "반도체 강세 영향으로 보여요" },
      { id: "KR:2", reason: "외국인 순매도 영향으로 보여요" },
    ]);
    const a = await getMoverReasons([], { config, fetchImpl });
    const b = await getMoverReasons([], { config, fetchImpl });
    expect(a.reasons).toEqual({ "KR:1": "반도체 강세 영향으로 보여요", "KR:2": "외국인 순매도 영향으로 보여요" });
    expect(b).toEqual(a);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.generationConfig.responseSchema.type).toBe("ARRAY");
  });

  it("움직인 종목 구성이 바뀌면 다시 만든다", async () => {
    const fetchImpl = reply([]);
    plainData.mockResolvedValue(data([card("KR:1", 4)]));
    await getMoverReasons([], { config, fetchImpl });
    plainData.mockResolvedValue(data([card("KR:1", 4), card("KR:2", 5)]));
    await getMoverReasons([], { config, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("getMoverReasons 검색 모드", () => {
  it("검색 키가 있으면 그 키로 google_search를 켜고 코드 블록 JSON도 읽는다", async () => {
    plainData.mockResolvedValue(data([card("KR:1", 4)]));
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '```json\n[{"id":"KR:1","reason":"수주 소식에 올랐어요"}]\n```' }] } }] }),
    }));
    const r = await getMoverReasons([], { config: { ...config, searchApiKey: "paid" }, fetchImpl });
    expect(r.reasons).toEqual({ "KR:1": "수주 소식에 올랐어요" });
    expect(r.source).toBe("news");
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.headers["x-goog-api-key"]).toBe("paid");
    const body = JSON.parse(init.body);
    expect(body.tools).toEqual([{ google_search: {} }]);
    expect(body.generationConfig.responseSchema).toBeUndefined();
  });
});

describe("getMoverReasons 검색 실패", () => {
  it("유료 키가 실패하면 무료 키로 시세·수급 모드를 쓴다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    plainData.mockResolvedValue(data([card("KR:1", 4)]));
    const fetchImpl = vi.fn(async (url, init) =>
      init.headers["x-goog-api-key"] === "paid"
        ? { ok: false, status: 402, json: async () => ({ error: { message: "credits depleted" } }) }
        : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '[{"id":"KR:1","reason":"수급 영향으로 보여요"}]' }] } }] }) },
    );
    const r = await getMoverReasons([], { config: { ...config, searchApiKey: "paid" }, fetchImpl });
    expect(r.source).toBe("data");
    expect(r.reasons).toEqual({ "KR:1": "수급 영향으로 보여요" });
  });
});
