import { beforeEach, describe, expect, it, vi } from "vitest";

const { adminClientMock, getUserMock, verifyOtpMock, signOutMock } = vi.hoisted(() => ({
  adminClientMock: vi.fn(),
  getUserMock: vi.fn(),
  verifyOtpMock: vi.fn(),
  signOutMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ adminClient: adminClientMock }));
vi.mock("@/lib/supabase/server", () => ({
  getUser: getUserMock,
  createClient: async () => ({
    auth: {
      verifyOtp: verifyOtpMock,
      signOut: signOutMock,
      getClaims: async () => ({ data: { claims: { session_id: SESSION } }, error: null }),
    },
  }),
}));

const SESSION = "22222222-2222-4222-8222-222222222222";

const { createLoginCode, hashLoginCode, hashLoginIp, normalizeLoginCode } = await import("@/lib/login-code");
const issue = await import("@/app/api/login-code/route");
const redeem = await import("@/app/api/login-code/redeem/route");
const devices = await import("@/app/api/login-devices/route");
const signout = await import("@/app/auth/signout/route");
const { deviceName } = await import("@/lib/login-device");

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.stubEnv("ALLOWED_EMAILS", "");
});

describe("일회용 로그인 코드", () => {
  it("헷갈리는 글자 없이 8자리를 만들고, 소문자·하이픈·공백 입력을 받아준다", () => {
    const code = createLoginCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(normalizeLoginCode(` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `)).toBe(code);
  });

  it("형식이 틀린 입력은 거른다", () => {
    for (const bad of [undefined, null, 12345678, "", "ABCD234", "ABCD23456", "ABCD234O", "A".repeat(1000)]) {
      expect(normalizeLoginCode(bad)).toBeNull();
    }
  });

  it("해시는 서버 비밀키에 따라 달라지고 코드와 주소가 섞이지 않는다", () => {
    const a = hashLoginCode("ABCD2345");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(hashLoginIp("ABCD2345")).not.toBe(a);
    vi.stubEnv("SUPABASE_SECRET_KEY", "other");
    expect(hashLoginCode("ABCD2345")).not.toBe(a);
  });
});

describe("POST /api/login-code", () => {
  it("로그인하지 않으면 401", async () => {
    getUserMock.mockResolvedValue(null);
    expect((await issue.POST()).status).toBe(401);
    expect(adminClientMock).not.toHaveBeenCalled();
  });

  it("세션 사용자의 코드를 해시로만 저장하고 5분 만료를 건다", async () => {
    getUserMock.mockResolvedValue({ id: "user-1" });
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({ upsert }));
    adminClientMock.mockReturnValue({ from });
    const before = Date.now();

    const response = await issue.POST();
    const body = await response.json();
    const [row, options] = upsert.mock.calls[0];

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(from).toHaveBeenCalledWith("login_codes");
    expect(row).toEqual({ user_id: "user-1", code_hash: hashLoginCode(body.code), expires_at: expect.any(String) });
    expect(JSON.stringify(row)).not.toContain(body.code);
    const ttl = Date.parse(row.expires_at) - before;
    expect(ttl).toBeGreaterThanOrEqual(300_000);
    expect(ttl).toBeLessThan(305_000);
    expect(options).toEqual({ onConflict: "user_id" });
  });
});

describe("POST /api/login-code/redeem", () => {
  const post = (body, headers = {}) =>
    redeem.POST(
      new Request("https://briefo.test/api/login-code/redeem", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": "203.0.113.5", ...headers },
        body: JSON.stringify(body),
      }),
    );

  function fakeAdmin(result, email = "me@example.com", insertError = null) {
    const insert = vi.fn().mockResolvedValue({ error: insertError });
    const admin = {
      insert,
      from: vi.fn(() => ({ insert })),
      rpc: vi.fn(() => ({ single: async () => ({ data: result, error: null }) })),
      auth: {
        admin: {
          getUserById: vi.fn(async () => ({ data: { user: { email } }, error: null })),
          generateLink: vi.fn(async () => ({ data: { properties: { hashed_token: "hashed" } }, error: null })),
        },
      },
    };
    adminClientMock.mockReturnValue(admin);
    return admin;
  }

  it("맞는 코드를 코드 주인의 세션으로 바꾼다", async () => {
    const admin = fakeAdmin({ status: "ok", owner_id: "user-1" });
    verifyOtpMock.mockResolvedValue({ error: null });

    const response = await post({ code: "abcd-2345" }, { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0)" });

    expect(response.status).toBe(204);
    expect(admin.rpc).toHaveBeenCalledWith("redeem_login_code", {
      p_code_hash: hashLoginCode("ABCD2345"),
      p_ip_hash: hashLoginIp("203.0.113.5"),
    });
    expect(admin.auth.admin.getUserById).toHaveBeenCalledWith("user-1");
    expect(admin.auth.admin.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "me@example.com" });
    expect(verifyOtpMock).toHaveBeenCalledWith({ token_hash: "hashed", type: "email" });
    expect(admin.from).toHaveBeenCalledWith("login_devices");
    expect(admin.insert).toHaveBeenCalledWith({ session_id: SESSION, user_id: "user-1", name: "아이폰" });
  });

  it("기기를 기록하지 못하면 만든 세션을 끝낸다", async () => {
    fakeAdmin({ status: "ok", owner_id: "user-1" }, "me@example.com", new Error("insert failed"));
    verifyOtpMock.mockResolvedValue({ error: null });
    await expect(post({ code: "ABCD2345" })).rejects.toThrow("insert failed");
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    ["invalid", 401],
    ["limited", 429],
  ])("%s 이면 %i 이고 세션을 만들지 않는다", async (status, expected) => {
    const admin = fakeAdmin({ status, owner_id: null });
    expect((await post({ code: "ABCD2345" })).status).toBe(expected);
    expect(admin.auth.admin.generateLink).not.toHaveBeenCalled();
    expect(verifyOtpMock).not.toHaveBeenCalled();
  });

  it("ALLOWED_EMAILS에 없는 계정은 막는다", async () => {
    vi.stubEnv("ALLOWED_EMAILS", "other@example.com");
    const admin = fakeAdmin({ status: "ok", owner_id: "user-1" });
    expect((await post({ code: "ABCD2345" })).status).toBe(403);
    expect(admin.auth.admin.generateLink).not.toHaveBeenCalled();
  });

  it("형식이 틀린 코드와 JSON이 아닌 요청은 DB에 가지 않는다", async () => {
    expect((await post({ code: "1234" })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    expect((await post({ code: "ABCD2345" }, { "content-type": "text/plain" })).status).toBe(415);
    expect(adminClientMock).not.toHaveBeenCalled();
  });
});

describe("/api/login-devices", () => {
  const remove = (id) => devices.DELETE(new Request(`https://briefo.test/api/login-devices?id=${id}`, { method: "DELETE" }));

  it("로그인하지 않으면 401", async () => {
    getUserMock.mockResolvedValue(null);
    expect((await devices.GET()).status).toBe(401);
    expect((await remove(SESSION)).status).toBe(401);
    expect(adminClientMock).not.toHaveBeenCalled();
  });

  it("내 기기만 조회하고 지금 쓰는 기기를 표시한다", async () => {
    getUserMock.mockResolvedValue({ id: "user-1", sessionId: SESSION });
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      order: vi.fn().mockResolvedValue({
        data: [
          { session_id: SESSION, name: "아이폰", connected_at: "2027-01-02T05:00:00Z" },
          { session_id: "other", name: "아이패드", connected_at: "2027-01-01T05:00:00Z" },
        ],
        error: null,
      }),
    };
    adminClientMock.mockReturnValue({ from: vi.fn(() => query) });

    const body = await (await devices.GET()).json();

    expect(query.eq).toHaveBeenCalledWith("user_id", "user-1");
    expect(body.devices).toEqual([
      { id: SESSION, name: "아이폰", connectedAt: "2027-01-02T05:00:00Z", current: true },
      { id: "other", name: "아이패드", connectedAt: "2027-01-01T05:00:00Z", current: false },
    ]);
  });

  it("해제할 때 세션 사용자의 id를 함께 넘긴다", async () => {
    getUserMock.mockResolvedValue({ id: "user-1" });
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    adminClientMock.mockReturnValue({ rpc });
    expect((await remove("not-a-uuid")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect((await remove(SESSION)).status).toBe(204);
    expect(rpc).toHaveBeenCalledWith("revoke_login_device", { p_user_id: "user-1", p_session_id: SESSION });
  });
});

describe("기기 이름과 로그아웃", () => {
  it("User-Agent로 기기를 구분한다", () => {
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)")).toBe("아이폰");
    expect(deviceName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("Mac 또는 아이패드");
    expect(deviceName(null)).toBe("기타 기기");
  });

  it("로그아웃은 누른 기기에만 적용한다", async () => {
    const response = await signout.POST(new Request("https://briefo.test/auth/signout", { method: "POST" }));
    expect(response.status).toBe(303);
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });
});
