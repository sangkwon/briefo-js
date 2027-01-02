import { beforeEach, describe, expect, it, vi } from "vitest";

const { adminClientMock, getUserMock, widgetSectionsMock } = vi.hoisted(() => ({
  adminClientMock: vi.fn(),
  getUserMock: vi.fn(),
  widgetSectionsMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ adminClient: adminClientMock }));
vi.mock("@/lib/supabase/server", () => ({ getUser: getUserMock }));
vi.mock("@/lib/market", () => ({ widgetSections: widgetSectionsMock }));

const { widgetChart, widgetJson } = await import("@/lib/widget");
const { bearerWidgetToken, createWidgetToken, hashWidgetToken, widgetDeviceName } = await import("@/lib/widget-token");
const { createSwiftbarToken } = await import("@/lib/swiftbar-token");
const { hashLoginCode } = await import("@/lib/login-code");
const widget = await import("@/app/api/widget/route");
const connect = await import("@/app/api/widget/connect/route");
const devices = await import("@/app/api/widget-devices/route");

const DEVICE = "33333333-3333-4333-8333-333333333333";
const MIN = 60_000;

/** 체이닝되는 가짜 쿼리. await하면 result를 준다 */
function fakeQuery(result) {
  const q = { then: (ok, fail) => Promise.resolve(result).then(ok, fail) };
  for (const m of ["select", "eq", "order", "delete", "insert", "maybeSingle"]) q[m] = vi.fn(() => q);
  return q;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.stubEnv("ALLOWED_EMAILS", "");
});

describe("위젯 그래프", () => {
  it("전일 종가를 포함해 0~1 좌표로 바꾸고 체결 없는 구간에서 선을 끊는다", () => {
    const series = [{ t: 0, v: 110 }, { t: 5 * MIN, v: 120 }, { t: 50 * MIN, v: 105 }];
    expect(widgetChart(series, 100)).toEqual({ base: 1, lines: [[[0, 0.5], [0.1, 0]], [[1, 0.75]]] });
  });

  it("점이 모자라면 그래프가 없고, 값이 모두 같으면 가운데에 그린다", () => {
    expect(widgetChart([{ t: 0, v: 1 }], 1)).toBeNull();
    expect(widgetChart(undefined, 1)).toBeNull();
    expect(widgetChart([{ t: 0, v: 5 }, { t: MIN, v: 5 }], null)).toEqual({ base: null, lines: [[[0, 0.5], [1, 0.5]]] });
  });
});

describe("위젯 JSON", () => {
  it("국내는 종목명, 미국은 티커로 표시하고 실패한 종목도 자리를 지킨다", () => {
    const out = widgetJson({
      asOf: "2027-01-02T05:00:00.000Z",
      indexes: [
        { id: "KOSPI", section: "KR_INDEX", name: "KOSPI", price: 5177.8, changePct: -1.16 },
        { id: "SPX", section: "US_INDEX", name: "S&P 500", price: 7265.61, changePct: 0 },
        { id: "NDX", section: "US_INDEX", name: "나스닥 100", price: 27264.36, changePct: 1.2 },
      ],
      stocks: [
        { section: "KR_STOCK", name: "삼성전자", symbol: "005930", price: 176100, changePct: -2.76, prevClose: 181100, link: "https://a", series: [] },
        { section: "US_STOCK", name: "엔비디아", symbol: "NVDA", error: "KIS 오류" },
      ],
    });
    expect(out.indexes.map((i) => [i.name, i.price, i.changePct, i.tone])).toEqual([
      ["코스피", "5,177.80", "-1.16%", -1],
      ["S&P500", "7,265.61", "0.00%", 0],
      ["나스닥 100", "27,264.36", "+1.20%", 1],
    ]);
    expect(out.stocks).toEqual([
      { name: "삼성전자", price: "176,100", changePct: "-2.76%", tone: -1, link: "https://a", chart: null },
      { name: "NVDA", price: "-", changePct: "-", tone: 0, link: null, chart: null },
    ]);
  });
});

describe("위젯 토큰", () => {
  const bearer = (token) => new Headers({ authorization: `Bearer ${token}` });

  it("메뉴바 토큰과 서로 통하지 않는다", () => {
    const token = createWidgetToken();
    expect(bearerWidgetToken(bearer(token))).toBe(token);
    expect(bearerWidgetToken(bearer(createSwiftbarToken()))).toBeNull();
    expect(bearerWidgetToken(new Headers())).toBeNull();
  });

  it("기기 이름을 정리하고 40자로 자른다", () => {
    expect(widgetDeviceName(" SM-A1\n25N\u0000 ")).toBe("SM-A1 25N");
    expect(widgetDeviceName("가".repeat(50))).toHaveLength(40);
    for (const bad of [undefined, 3, "", " \n"]) expect(widgetDeviceName(bad)).toBe("Android 기기");
  });
});

describe("/api/widget", () => {
  const request = (token, method = "GET") =>
    new Request("https://briefo.test/api/widget", { method, headers: token ? { authorization: `Bearer ${token}` } : {} });

  it("토큰이 없거나 해제됐으면 401이고 시세를 조회하지 않는다", async () => {
    expect((await widget.GET(request())).status).toBe(401);
    adminClientMock.mockReturnValue({ from: () => fakeQuery({ data: null, error: null }) });
    expect((await widget.GET(request(createWidgetToken()))).status).toBe(401);
    expect(widgetSectionsMock).not.toHaveBeenCalled();
  });

  it("토큰 주인의 관심종목으로 조회하고 캐시하지 않는다", async () => {
    const token = createWidgetToken();
    const device = fakeQuery({ data: { user_id: "user-1" }, error: null });
    const list = fakeQuery({ data: [{ market: "US", symbol: "NVDA" }], error: null });
    adminClientMock.mockReturnValue({ from: (t) => (t === "widget_devices" ? device : list) });
    widgetSectionsMock.mockResolvedValue({ asOf: "x", indexes: [], stocks: [] });

    const res = await widget.GET(request(token));

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(device.eq).toHaveBeenCalledWith("token_hash", hashWidgetToken(token));
    expect(list.eq).toHaveBeenCalledWith("user_id", "user-1");
    expect(widgetSectionsMock).toHaveBeenCalledWith([{ market: "US", symbol: "NVDA" }]);
  });

  it("앱에서 해제하면 그 토큰만 지운다", async () => {
    const token = createWidgetToken();
    const q = fakeQuery({ error: null });
    adminClientMock.mockReturnValue({ from: () => q });
    expect((await widget.DELETE(request(token, "DELETE"))).status).toBe(204);
    expect(q.delete).toHaveBeenCalledOnce();
    expect(q.eq.mock.calls).toEqual([["token_hash", hashWidgetToken(token)]]);
  });
});

describe("POST /api/widget/connect", () => {
  const post = (body, type = "application/json") =>
    connect.POST(new Request("https://briefo.test/api/widget/connect", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) }));

  function admin(redeemed) {
    const q = fakeQuery({ error: null });
    const client = {
      rpc: vi.fn(() => ({ single: async () => ({ data: redeemed, error: null }) })),
      auth: { admin: { getUserById: async () => ({ data: { user: { email: "me@example.com" } }, error: null }) } },
      from: vi.fn(() => q),
    };
    adminClientMock.mockReturnValue(client);
    return { client, q };
  }

  it("코드를 기기별 토큰으로 바꾸고 해시만 저장한다. 메뉴바 토큰은 건드리지 않는다", async () => {
    const { client, q } = admin({ status: "ok", owner_id: "user-1" });
    const res = await post({ code: "abcd-2345", name: "SM-A125N" });
    const { token } = await res.json();

    expect(client.rpc).toHaveBeenCalledWith("redeem_login_code", expect.objectContaining({ p_code_hash: hashLoginCode("ABCD2345") }));
    expect(client.from.mock.calls).toEqual([["widget_devices"]]);
    expect(q.insert).toHaveBeenCalledWith({ user_id: "user-1", token_hash: hashWidgetToken(token), name: "SM-A125N" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("틀린 코드·시도 초과·허용 안 된 계정에는 토큰을 만들지 않는다", async () => {
    expect((await post({ code: "ABCD2345" }, "text/plain")).status).toBe(415);
    expect((await post({ code: "짧음" })).status).toBe(400);
    for (const [status, http] of [["invalid", 401], ["limited", 429]]) {
      const { q } = admin({ status, owner_id: null });
      expect((await post({ code: "ABCD2345" })).status).toBe(http);
      expect(q.insert).not.toHaveBeenCalled();
    }
    vi.stubEnv("ALLOWED_EMAILS", "other@example.com");
    const { q } = admin({ status: "ok", owner_id: "user-1" });
    expect((await post({ code: "ABCD2345" })).status).toBe(403);
    expect(q.insert).not.toHaveBeenCalled();
  });
});

describe("/api/widget-devices", () => {
  const del = (id) => devices.DELETE(new Request(`https://briefo.test/api/widget-devices?id=${id}`, { method: "DELETE" }));

  it("로그인이 필요하다", async () => {
    getUserMock.mockResolvedValue(null);
    expect((await devices.GET()).status).toBe(401);
    expect((await del(DEVICE)).status).toBe(401);
  });

  it("내 기기만 보여주고 해제한다", async () => {
    getUserMock.mockResolvedValue({ id: "user-1" });
    const q = fakeQuery({ data: [{ id: DEVICE, name: "SM-A125N", connected_at: "2027-01-02" }], error: null });
    adminClientMock.mockReturnValue({ from: () => q });

    expect(await (await devices.GET()).json()).toEqual({ devices: [{ id: DEVICE, name: "SM-A125N", connectedAt: "2027-01-02" }] });
    expect(q.eq).toHaveBeenCalledWith("user_id", "user-1");

    q.eq.mockClear();
    expect((await del("x")).status).toBe(400);
    expect(q.delete).not.toHaveBeenCalled();
    expect((await del(DEVICE)).status).toBe(204);
    expect(q.eq.mock.calls).toEqual([["user_id", "user-1"], ["id", DEVICE]]);
  });
});
