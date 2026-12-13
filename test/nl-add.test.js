import { describe, it, expect, vi } from "vitest";

const { cleanTargets, extractTargets, resolveTargets } = await import("@/lib/nl-add");

describe("cleanTargets", () => {
  it("형식이 맞는 것만, 중복 없이", () => {
    expect(
      cleanTargets([
        { query: " NVDA ", market: "US" },
        { query: "nvda", market: "US" },
        { query: "SK하이닉스", market: "KR" },
        { query: "", market: "KR" },
        { query: "X", market: "JP" },
        null,
      ]),
    ).toEqual([
      { query: "NVDA", market: "US", action: "add" },
      { query: "SK하이닉스", market: "KR", action: "add" },
    ]);
    expect(cleanTargets([{ query: "현대차", market: "KR", action: "remove" }, { query: "현대차", market: "KR", action: "add" }])).toEqual([
      { query: "현대차", market: "KR", action: "remove" },
      { query: "현대차", market: "KR", action: "add" },
    ]);
    expect(cleanTargets("x")).toEqual([]);
  });
});

describe("extractTargets", () => {
  it("무료 키로 JSON 모드 호출", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '[{"query":"NVDA","market":"US","action":"add"}]' }] } }] }),
    }));
    const r = await extractTargets("엔비디아 추가", { config: { apiKey: "free", model: "m", searchApiKey: "paid" }, fetchImpl });
    expect(r).toEqual([{ query: "NVDA", market: "US", action: "add" }]);
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.headers["x-goog-api-key"]).toBe("free");
    const body = JSON.parse(init.body);
    expect(body.tools).toBeUndefined();
    expect(body.generationConfig.responseSchema.type).toBe("ARRAY");
  });
});

describe("resolveTargets", () => {
  const db = {
    SK하이닉스: [
      { market: "US", symbol: "SKHY", name: "SK하이닉스(ADR)" },
      { market: "KR", symbol: "000660", name: "SK하이닉스", extra: 1 },
    ],
    하이닉스: [{ market: "KR", symbol: "000660", name: "SK하이닉스" }],
    NVDA: [{ market: "US", symbol: "NVDA", name: "엔비디아" }],
    없음: [],
  };
  const find = async (q) => db[q] || [];

  it("모델이 짚은 시장을 앞에 두고 첫 후보를 고른다", async () => {
    const r = await resolveTargets(
      [
        { query: "SK하이닉스", market: "KR" },
        { query: "NVDA", market: "US" },
      ],
      find,
    );
    expect(r[0].pick).toEqual({ market: "KR", symbol: "000660", name: "SK하이닉스" });
    expect(r[0].options.map((o) => o.symbol)).toEqual(["000660", "SKHY"]);
    expect(r[1].pick.symbol).toBe("NVDA");
  });

  it("못 찾으면 pick 없이 남기고, 이미 고른 종목은 빼다", async () => {
    const r = await resolveTargets(
      [
        { query: "SK하이닉스", market: "KR" },
        { query: "하이닉스", market: "KR" },
        { query: "없음", market: "KR" },
      ],
      find,
    );
    expect(r.map((c) => c.query)).toEqual(["SK하이닉스", "없음"]);
    expect(r[1].pick).toBeNull();
    expect(r[1].options).toEqual([]);
  });
});

describe("resolveTargets 제거", () => {
  const owned = [
    { id: 1, market: "KR", symbol: "005380", name: "현대차" },
    { id: 2, market: "US", symbol: "NVDA", name: "엔비디아" },
  ];
  const find = async (q) => ({ 현대차: [{ market: "KR", symbol: "005380", name: "현대차" }], NVDA: [{ market: "US", symbol: "NVDA", name: "엔비디아" }] })[q] || [];

  it("관심종목에 있는 종목을 고른다", async () => {
    const r = await resolveTargets([{ query: "현대차", market: "KR", action: "remove" }], find, owned);
    expect(r).toEqual([{ action: "remove", query: "현대차", market: "KR", options: [owned[0]], pick: owned[0] }]);
  });

  it("검색 결과가 없어도 관심종목 이름으로 찾고, 검색이 실패해도 계속한다", async () => {
    const r1 = await resolveTargets([{ query: "엔비디", market: "US", action: "remove" }], find, owned);
    expect(r1[0].pick.symbol).toBe("NVDA");
    const broken = async () => Promise.reject(new Error("down"));
    const r2 = await resolveTargets([{ query: "현대차", market: "KR", action: "remove" }], broken, owned);
    expect(r2[0].pick.id).toBe(1);
  });

  it("관심종목에 없으면 pick 없음", async () => {
    const r = await resolveTargets([{ query: "삼성전자", market: "KR", action: "remove" }], find, owned);
    expect(r[0].pick).toBeNull();
  });

  it("같은 종목 추가와 제거는 따로 남는다", async () => {
    const r = await resolveTargets(
      [
        { query: "NVDA", market: "US", action: "remove" },
        { query: "NVDA", market: "US", action: "add" },
      ],
      find,
      owned,
    );
    expect(r.map((c) => c.action)).toEqual(["remove", "add"]);
  });
});
