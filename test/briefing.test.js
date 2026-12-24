import { describe, it, expect, vi, beforeEach } from "vitest";

const plainData = vi.fn();
vi.mock("@/lib/market", async (importOriginal) => ({
  usRegular: (await importOriginal()).usRegular,
  plainData: (...a) => plainData(...a),
  krActive: (now) => now.getUTCHours() >= 0 && now.getUTCHours() < 9, // 테스트용: UTC 0~9시(=KST 9~18시)를 장중으로
}));
vi.mock("@/lib/format", () => ({ plainText: () => "AS_OF test\nKR_INDEX|코스피|0001|...\n" }));
vi.mock("@/lib/holidays", async (importOriginal) => ({ ...(await importOriginal()), loadKrCalendar: async () => {} }));

const {
  briefingMode,
  briefingSession,
  briefingTtl,
  briefingHeader,
  briefingPrompt,
  briefingKey,
  usRegular,
  watchlistKey,
  getBriefing,
  SYSTEM_PROMPTS,
  BRIEFING_OPEN_TTL,
  BRIEFING_IDLE_TTL,
} = await import("@/lib/briefing");
const { __clearCache } = await import("@/lib/cache");
const { rememberKrDays, __clearHolidays } = await import("@/lib/holidays");

const okFetch = (body) =>
  vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));
const reply = (text) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] });
const at = (iso) => new Date(iso);

beforeEach(() => {
  __clearCache();
  __clearHolidays();
  plainData.mockReset();
  plainData.mockResolvedValue({ asOf: "2026-12-14T04:05:00.000Z" });
});

describe("briefingMode", () => {
  it("한국 평일 09:00부터 kr (겨울)", () => {
    expect(briefingMode(at("2026-12-13T23:59:00Z"))).toBe("us"); // 월 KST 08:59
    expect(briefingMode(at("2026-12-14T00:00:00Z"))).toBe("kr"); // 월 KST 09:00
  });

  it("한국 평일 09:00부터 kr (여름)", () => {
    expect(briefingMode(at("2026-07-14T23:59:00Z"))).toBe("us"); // 수 KST 08:59
    expect(briefingMode(at("2026-07-15T00:00:00Z"))).toBe("kr"); // 수 KST 09:00
  });

  it("미국 개장 ET 09:30부터 us — 표준시(EST, KST 23:30)", () => {
    expect(briefingMode(at("2026-12-14T14:29:00Z"))).toBe("kr"); // ET 09:29
    expect(briefingMode(at("2026-12-14T14:30:00Z"))).toBe("us"); // ET 09:30
  });

  it("미국 개장 ET 09:30부터 us — 서머타임(EDT, KST 22:30)", () => {
    expect(briefingMode(at("2026-07-15T13:29:00Z"))).toBe("kr"); // ET 09:29
    expect(briefingMode(at("2026-07-15T13:30:00Z"))).toBe("us"); // ET 09:30
  });

  it("서머타임 시작 전후(2026-03-08) 개장 시각이 한 시간 당겨진다", () => {
    // 금 3/6 (EST): KST 22:30은 ET 08:30 → 아직 kr, KST 23:30이 개장
    expect(briefingMode(at("2026-03-06T13:30:00Z"))).toBe("kr");
    expect(briefingMode(at("2026-03-06T14:29:00Z"))).toBe("kr");
    expect(briefingMode(at("2026-03-06T14:30:00Z"))).toBe("us");
    // 월 3/9 (EDT): KST 22:30이 개장
    expect(briefingMode(at("2026-03-09T13:29:00Z"))).toBe("kr");
    expect(briefingMode(at("2026-03-09T13:30:00Z"))).toBe("us");
  });

  it("서머타임 끝 전후(2026-11-01)", () => {
    expect(briefingMode(at("2026-10-30T13:30:00Z"))).toBe("us"); // 금 EDT 09:30
    expect(briefingMode(at("2026-11-02T13:30:00Z"))).toBe("kr"); // 월 EST 08:30
    expect(briefingMode(at("2026-11-02T14:30:00Z"))).toBe("us"); // 월 EST 09:30
  });

  it("금요일 밤·주말·월요일 아침", () => {
    expect(briefingMode(at("2026-12-18T14:00:00Z"))).toBe("kr"); // 금 KST 23:00 (ET 09:00)
    expect(briefingMode(at("2026-12-18T14:30:00Z"))).toBe("us"); // 금 KST 23:30 (ET 09:30)
    expect(briefingMode(at("2026-12-19T03:00:00Z"))).toBe("us"); // 토 KST 12:00
    expect(briefingMode(at("2026-12-20T03:00:00Z"))).toBe("us"); // 일 KST 12:00
    expect(briefingMode(at("2026-12-20T23:00:00Z"))).toBe("us"); // 월 KST 08:00
    expect(briefingMode(at("2026-12-21T00:00:00Z"))).toBe("kr"); // 월 KST 09:00
  });
});

describe("usRegular / briefingSession", () => {
  it("평일 ET 09:30~16:00만 정규장", () => {
    expect(usRegular(at("2026-12-14T14:30:00Z"))).toBe(true);
    expect(usRegular(at("2026-12-14T20:59:00Z"))).toBe(true);
    expect(usRegular(at("2026-12-14T21:00:00Z"))).toBe(false);
    expect(usRegular(at("2026-12-19T15:00:00Z"))).toBe(false); // 토
  });

  it("모드별 장 상태", () => {
    expect(briefingSession("kr", at("2026-12-14T04:00:00Z"))).toMatch(/장중/); // KST 13:00
    expect(briefingSession("kr", at("2026-12-14T07:00:00Z"))).toMatch(/마감 후/); // KST 16:00
    expect(briefingSession("us", at("2026-12-14T15:00:00Z"))).toMatch(/장중/);
    expect(briefingSession("us", at("2026-12-14T22:00:00Z"))).toMatch(/마감 후/);
  });
});

describe("briefingTtl", () => {
  it("국내 장중 30분, 미국 정규장 중 30분, 그 밖 3시간", () => {
    expect(briefingTtl(at("2026-12-14T02:00:00Z"))).toBe(BRIEFING_OPEN_TTL); // KST 11:00
    expect(briefingTtl(at("2026-12-14T15:00:00Z"))).toBe(BRIEFING_OPEN_TTL); // ET 10:00
    expect(briefingTtl(at("2026-07-15T13:45:00Z"))).toBe(BRIEFING_OPEN_TTL); // EDT 09:45
    expect(briefingTtl(at("2026-12-14T12:00:00Z"))).toBe(BRIEFING_IDLE_TTL); // ET 07:00
    expect(briefingTtl(at("2026-12-14T21:30:00Z"))).toBe(BRIEFING_IDLE_TTL); // ET 16:30
    expect(briefingTtl(at("2026-12-19T15:00:00Z"))).toBe(BRIEFING_IDLE_TTL); // 토
  });
});

describe("briefingHeader", () => {
  it("한국 시각 HH시 MM분 기준(출처)", () => {
    expect(briefingHeader("2026-12-14T04:05:00.000Z")).toBe("13시 05분 기준(한국투자증권)");
    expect(briefingHeader("2026-12-13T15:30:00.000Z")).toBe("00시 30분 기준(한국투자증권)");
  });
});

describe("briefingPrompt", () => {
  it("머리말·장 상태·데이터를 담는다", () => {
    const p = briefingPrompt("DATA", "13시 05분 기준(한국투자증권)", "국내 정규장 장중");
    expect(p).toContain("머리말: 13시 05분 기준(한국투자증권)");
    expect(p).toContain("장 상태: 국내 정규장 장중");
    expect(p).toContain("DATA");
  });
});

describe("SYSTEM_PROMPTS", () => {
  it("kr·us 두 모드만, 공통 규칙 유지", () => {
    expect(Object.keys(SYSTEM_PROMPTS).sort()).toEqual(["kr", "us"]);
    for (const s of Object.values(SYSTEM_PROMPTS)) {
      expect(s).toContain("머리말");
      expect(s).toContain("지어내지 않는다");
      expect(s).toContain("투자 권유");
    }
    expect(SYSTEM_PROMPTS.kr).toContain("코스피");
    expect(SYSTEM_PROMPTS.us).toContain("S&P500");
    expect(SYSTEM_PROMPTS.us).toContain("국내장");
  });
});

describe("watchlistKey / briefingKey", () => {
  const a = [{ market: "KR", symbol: "005930" }];

  it("구성이 같으면 같고 다르면 다르다", () => {
    expect(watchlistKey(a)).toBe(watchlistKey([{ market: "KR", symbol: "005930", name: "x" }]));
    expect(watchlistKey(a)).not.toBe(watchlistKey([{ market: "US", symbol: "NVDA" }]));
  });

  it("모드나 장 상태가 다르면 키가 다르다", () => {
    const kr = briefingKey("m", "kr", "국내 정규장 장중", a);
    expect(kr).not.toBe(briefingKey("m", "us", "국내 정규장 장중", a));
    expect(kr).not.toBe(briefingKey("m", "kr", "국내 정규장 마감 후(오늘 마감 기준)", a));
    expect(kr).toBe(briefingKey("m", "kr", "국내 정규장 장중", a));
  });
});

describe("getBriefing", () => {
  const config = { apiKey: "k", model: "m" };
  const wl = [{ market: "KR", symbol: "005930" }];

  it("생성 후 캐시가 신선하면 Gemini를 다시 부르지 않는다", async () => {
    const fetchImpl = okFetch(reply("13시 05분 기준(한국투자증권) 코스피는…"));
    const now = at("2026-12-14T04:05:00Z");
    const a = await getBriefing(wl, { config, now, fetchImpl });
    const b = await getBriefing(wl, { config, now, fetchImpl });
    expect(a.text).toMatch(/^13시 05분 기준/);
    expect(a.mode).toBe("kr");
    expect(a.label).toBe("한국 브리핑");
    expect(a.asOf).toBe("2026-12-14T04:05:00.000Z");
    expect(a.model).toBe("m");
    expect(b).toEqual(a);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(plainData).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.contents[0].parts[0].text).toContain("머리말: 13시 05분 기준(한국투자증권)");
    expect(JSON.stringify(body)).toContain("코스피·코스닥 지수");
  });

  it("모드가 바뀌면 캐시를 쓰지 않고 미국 브리핑을 새로 만든다", async () => {
    const fetchImpl = okFetch(reply("…"));
    const kr = await getBriefing(wl, { config, now: at("2026-12-14T14:00:00Z"), fetchImpl }); // ET 09:00
    const us = await getBriefing(wl, { config, now: at("2026-12-14T14:31:00Z"), fetchImpl }); // ET 09:31
    expect(kr.mode).toBe("kr");
    expect(us.mode).toBe("us");
    expect(us.label).toBe("미국 브리핑");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const body = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(body.contents[0].parts[0].text).toContain("장 상태: 미국 정규장 장중");
    expect(JSON.stringify(body)).toContain("S&P500");
  });
});

describe("휴장일 (#48)", () => {
  it("국내 휴장일에는 한국 장 시간에도 us 모드", () => {
    rememberKrDays([{ date: "20261225", open: false }]);
    expect(briefingMode(at("2026-12-25T04:00:00Z"))).toBe("us"); // 금 KST 13:00
    expect(briefingMode(at("2026-12-24T04:00:00Z"))).toBe("kr"); // 목 KST 13:00 (정보 없음 → 평일)
  });

  it("NYSE 휴장일에는 미국 정규장 시간이어도 장중이 아니다", () => {
    expect(usRegular(at("2026-12-25T15:00:00Z"))).toBe(false); // 성탄절 ET 10:00
    expect(usRegular(at("2026-11-26T15:00:00Z"))).toBe(false); // 추수감사절
    expect(usRegular(at("2026-12-24T15:00:00Z"))).toBe(true);
    expect(briefingSession("us", at("2026-12-25T15:00:00Z"))).toMatch(/마감 후/);
  });

  it("조기 폐장일은 13:00 ET부터 마감 후 (#67)", () => {
    expect(briefingSession("us", at("2026-12-24T17:59:00Z"))).toMatch(/장중/);
    expect(briefingSession("us", at("2026-12-24T18:00:00Z"))).toMatch(/마감 후/); // KST 25일 03:00
    expect(briefingTtl(at("2026-12-24T18:00:00Z"))).toBe(BRIEFING_IDLE_TTL);
  });

  it("국내·미국 모두 휴장이면 3시간 TTL", () => {
    // 테스트용 krActive 목은 UTC 0~9시만 장중 → UTC 15시는 국내 밖
    expect(briefingTtl(at("2026-12-25T15:00:00Z"))).toBe(BRIEFING_IDLE_TTL);
  });
});
