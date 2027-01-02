import { beforeEach, describe, expect, it, vi } from "vitest";

const { adminClientMock, getUserMock, verifyOtpMock } = vi.hoisted(() => ({
  adminClientMock: vi.fn(),
  getUserMock: vi.fn(),
  verifyOtpMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ adminClient: adminClientMock }));
vi.mock("@/lib/supabase/server", () => ({
  getUser: getUserMock,
  createClient: async () => ({ auth: { verifyOtp: verifyOtpMock } }),
}));

const { createLoginCode, hashLoginCode, hashLoginIp, normalizeLoginCode } = await import("@/lib/login-code");
const issue = await import("@/app/api/login-code/route");
const redeem = await import("@/app/api/login-code/redeem/route");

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

  function fakeAdmin(result, email = "me@example.com") {
    const admin = {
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

    const response = await post({ code: "abcd-2345" });

    expect(response.status).toBe(204);
    expect(admin.rpc).toHaveBeenCalledWith("redeem_login_code", {
      p_code_hash: hashLoginCode("ABCD2345"),
      p_ip_hash: hashLoginIp("203.0.113.5"),
    });
    expect(admin.auth.admin.getUserById).toHaveBeenCalledWith("user-1");
    expect(admin.auth.admin.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "me@example.com" });
    expect(verifyOtpMock).toHaveBeenCalledWith({ token_hash: "hashed", type: "email" });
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
