// Gemini API(REST) 클라이언트 (#31, #32)
// 서버에서 직접 부른다. 키는 GEMINI_API_KEY (Google AI Studio, 결제 없는 프로젝트 = 무료 티어), 모델은 GEMINI_MODEL.
// 무료 티어에서는 Google 검색 그라운딩(tools: google_search)이 429로 막혀 있어 쓰지 않는다 (2026-12 확인).

// flash는 무료 티어에서 503(수요 과다)·지연이 잦아 lite를 기본으로 (2026-12 확인)
export const DEFAULT_MODEL = "gemini-flash-lite-latest";
const API = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 40 * 1000;

export const geminiConfig = (env = process.env) => ({
  apiKey: env.GEMINI_API_KEY || null,
  model: env.GEMINI_MODEL || DEFAULT_MODEL,
});

/**
 * generateContent 호출 → 본문 텍스트.
 * schema를 주면 JSON 모드(responseSchema)로 요청하고 파싱한 값을 돌려준다.
 */
export async function geminiGenerate(prompt, { apiKey, model, system, schema, fetchImpl = fetch, timeoutMs = TIMEOUT_MS }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY가 없습니다");
  const generationConfig = { temperature: 0.4, maxOutputTokens: 4096 };
  if (schema) Object.assign(generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const res = await fetchImpl(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`Gemini ${res.status}: ${json?.error?.message || res.statusText || "요청 실패"}`);
  }
  const cand = json?.candidates?.[0];
  const text = (cand?.content?.parts || [])
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) {
    const why = json?.promptFeedback?.blockReason || cand?.finishReason || "빈 응답";
    throw new Error(`Gemini 응답 없음 (${why})`);
  }
  if (!schema) return text;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Gemini JSON 응답을 읽지 못했습니다");
  }
}
