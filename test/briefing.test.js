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
  geminiConfig,
  geminiGenerate,
  watchlistKey,
  getBriefing,
  BRIEFING_OPEN_TTL,
  BRIEFING_IDLE_TTL,
  DEFAULT_MODEL,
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

describe("geminiConfig", () => {
  it("키가 없으면 null, 모델 기본값", () => {
    expect(geminiConfig({})).toEqual({ apiKey: null, model: DEFAULT_MODEL });
    expect(geminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "m" })).toEqual({ apiKey: "k", model: "m" });
  });
});

describe("geminiGenerate", () => {
  it("키를 헤더로 보내고 생각(thought) 부분은 빼고 본문만 돌려준다", async () => {
    const fetchImpl = okFetch({
      candidates: [{ content: { parts: [{ text: "생각", thought: true }, { text: " 본문 " }] } }],
    });
    const text = await geminiGenerate("p", { apiKey: "KEY", model: "m-1", system: "sys", fetchImpl });
    expect(text).toBe("본문");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toMatch(/\/models\/m-1:generateContent$/);
    expect(url).not.toContain("KEY");
    expect(init.headers["x-goog-api-key"]).toBe("KEY");
    const body = JSON.parse(init.body);
    expect(body.systemInstruction.parts[0].text).toBe("sys");
    expect(body.contents[0].parts[0].text).toBe("p");
  });

  it("키가 없으면 호출하지 않는다", async () => {
    const fetchImpl = vi.fn();
    await expect(geminiGenerate("p", { apiKey: null, model: "m", fetchImpl })).rejects.toThrow("GEMINI_API_KEY");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("HTTP 오류는 메시지와 함께 던진다", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      json: async () => ({ error: { message: "quota" } }),
    }));
    await expect(geminiGenerate("p", { apiKey: "k", model: "m", fetchImpl })).rejects.toThrow("Gemini 429: quota");
  });

  it("빈 응답이면 사유와 함께 던진다", async () => {
    const fetchImpl = okFetch({ promptFeedback: { blockReason: "SAFETY" } });
    await expect(geminiGenerate("p", { apiKey: "k", model: "m", fetchImpl })).rejects.toThrow("SAFETY");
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
