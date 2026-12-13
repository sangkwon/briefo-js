import { describe, it, expect, vi, beforeEach } from "vitest";

const plainData = vi.fn();
vi.mock("@/lib/market", () => ({
  plainData: (...a) => plainData(...a),
  krActive: (now) => now.getUTCHours() >= 0 && now.getUTCHours() < 9, // 테스트용: UTC 0~9시(=KST 9~18시)를 장중으로
}));
vi.mock("@/lib/format", () => ({ plainText: () => "AS_OF test\nKR_INDEX|코스피|0001|...\n" }));

const {
  briefingTtl,
  briefingHeader,
  briefingPrompt,
  watchlistKey,
  getBriefing,
  BRIEFING_OPEN_TTL,
  BRIEFING_IDLE_TTL,
} = await import("@/lib/briefing");
const { __clearCache } = await import("@/lib/cache");

const okFetch = (body) =>
  vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));
const reply = (text) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] });

beforeEach(() => {
  __clearCache();
  plainData.mockReset();
  plainData.mockResolvedValue({ asOf: "2026-12-14T04:05:00.000Z" });
});

describe("briefingTtl", () => {
  it("장중 30분, 장외 3시간", () => {
    expect(briefingTtl(new Date("2026-12-14T02:00:00Z"))).toBe(BRIEFING_OPEN_TTL);
    expect(briefingTtl(new Date("2026-12-14T12:00:00Z"))).toBe(BRIEFING_IDLE_TTL);
  });
});

describe("briefingHeader", () => {
  it("한국 시각 HH시 MM분 기준(출처)", () => {
    expect(briefingHeader("2026-12-14T04:05:00.000Z")).toBe("13시 05분 기준(한국투자증권)");
    expect(briefingHeader("2026-12-13T15:30:00.000Z")).toBe("00시 30분 기준(한국투자증권)");
  });
});

describe("briefingPrompt", () => {
  it("머리말과 데이터를 담는다", () => {
    const p = briefingPrompt("DATA", "13시 05분 기준(한국투자증권)");
    expect(p).toContain("머리말: 13시 05분 기준(한국투자증권)");
    expect(p).toContain("DATA");
  });
});

describe("watchlistKey", () => {
  it("구성이 같으면 같고 다르면 다르다", () => {
    const a = [{ market: "KR", symbol: "005930" }];
    expect(watchlistKey(a)).toBe(watchlistKey([{ market: "KR", symbol: "005930", name: "x" }]));
    expect(watchlistKey(a)).not.toBe(watchlistKey([{ market: "US", symbol: "NVDA" }]));
  });
});

describe("getBriefing", () => {
  const config = { apiKey: "k", model: "m" };
  const wl = [{ market: "KR", symbol: "005930" }];

  it("생성 후 캐시가 신선하면 Gemini를 다시 부르지 않는다", async () => {
    const fetchImpl = okFetch(reply("13시 05분 기준(한국투자증권) 코스피는…"));
    const now = new Date("2026-12-14T04:05:00Z");
    const a = await getBriefing(wl, { config, now, fetchImpl });
    const b = await getBriefing(wl, { config, now, fetchImpl });
    expect(a.text).toMatch(/^13시 05분 기준/);
    expect(a.asOf).toBe("2026-12-14T04:05:00.000Z");
    expect(a.model).toBe("m");
    expect(b).toEqual(a);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(plainData).toHaveBeenCalledTimes(1);
    const prompt = JSON.parse(fetchImpl.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(prompt).toContain("머리말: 13시 05분 기준(한국투자증권)");
  });
});
