import { describe, it, expect, vi } from "vitest";

const { geminiConfig, geminiGenerate, DEFAULT_MODEL } = await import("@/lib/gemini");

const okFetch = (body) => vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));

describe("geminiConfig", () => {
  it("키가 없으면 null, 모델 기본값", () => {
    expect(geminiConfig({})).toEqual({ apiKey: null, model: DEFAULT_MODEL, searchApiKey: null });
    expect(geminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "m", GEMINI_SEARCH_API_KEY: "s" })).toEqual({ apiKey: "k", model: "m", searchApiKey: "s" });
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

describe("geminiGenerate JSON 모드", () => {
  const schema = { type: "ARRAY", items: { type: "STRING" } };
  it("responseSchema를 보내고 파싱한 값을 돌려준다", async () => {
    const fetchImpl = okFetch({ candidates: [{ content: { parts: [{ text: '["a","b"]' }] } }] });
    const v = await geminiGenerate("p", { apiKey: "k", model: "m", schema, fetchImpl });
    expect(v).toEqual(["a", "b"]);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toEqual(schema);
  });
  it("JSON이 깨졌으면 던진다", async () => {
    const fetchImpl = okFetch({ candidates: [{ content: { parts: [{ text: "not json" }] } }] });
    await expect(geminiGenerate("p", { apiKey: "k", model: "m", schema, fetchImpl })).rejects.toThrow("JSON");
  });
});
