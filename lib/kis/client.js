// 한국투자증권(KIS) Open API 저수준 클라이언트.
// - 접근 토큰 발급/캐시 (토큰은 24시간 유효, 발급은 1분에 1회로 제한됨)
// - 초당 호출 제한(실전 20건/초)을 넘지 않도록 간단한 속도 제한
// - EGW00201(초당 거래건수 초과)은 잠시 후 재시도

import * as Sentry from "@sentry/nextjs";

const BASE_URLS = {
  real: "https://openapi.koreainvestment.com:9443",
  demo: "https://openapivts.koreainvestment.com:29443",
};

export class KisError extends Error {
  constructor(message, { code, status, trId } = {}) {
    super(message);
    this.name = "KisError";
    this.code = code;
    this.status = status;
    this.trId = trId;
  }
}

function config() {
  const appKey = process.env.KIS_APP_KEY;
  const appSecret = process.env.KIS_APP_SECRET;
  if (!appKey || !appSecret) {
    throw new KisError("KIS_APP_KEY / KIS_APP_SECRET 환경변수가 없습니다", { code: "NO_CREDENTIALS" });
  }
  const env = process.env.KIS_ENV === "demo" ? "demo" : "real";
  return { appKey, appSecret, baseUrl: BASE_URLS[env] };
}

// ---- 토큰 저장소 -------------------------------------------------------------
// 서버리스 인스턴스마다 메모리가 따로라서, 외부 저장소(setTokenStore)를 붙이면
// 인스턴스끼리 토큰을 공유해 재발급을 줄인다. 없으면 메모리만 쓴다.
let memoryToken = null; // { token, expiresAt }
let externalStore = null; // { get(): Promise<{token, expiresAt}|null>, set(v): Promise<void> }
let pendingIssue = null;
// KIS가 만료 전에 거부한 토큰(앱키 재발급 등). 저장소에 만료 시각이 남은 채 있어도 다시 쓰지 않는다 (#72)
let rejectedToken = null;
let lastIssueAt = 0;

export function setTokenStore(store) {
  externalStore = store;
}

const EXPIRY_MARGIN_MS = 10 * 60 * 1000;
const ISSUE_INTERVAL_MS = 60 * 1000; // 발급은 1분에 1회
const TOKEN_REJECTED = new Set(["EGW00121", "EGW00123"]); // 유효하지 않은 토큰, 기간이 만료된 토큰

function valid(t) {
  return t && t.token && t.token !== rejectedToken && t.expiresAt - EXPIRY_MARGIN_MS > Date.now();
}

async function issueToken() {
  const { appKey, appSecret, baseUrl } = config();
  const res = await fetch(`${baseUrl}/oauth2/tokenP`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ grant_type: "client_credentials", appkey: appKey, appsecret: appSecret }),
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new KisError(`토큰 발급 실패: ${body.error_description || body.msg1 || res.status}`, {
      code: body.error_code || "TOKEN_FAILED",
      status: res.status,
    });
  }
  // expires_in(초)이 기본. 없으면 24시간으로 본다.
  const ttl = Number(body.expires_in) > 0 ? Number(body.expires_in) * 1000 : 24 * 3600 * 1000;
  return { token: body.access_token, expiresAt: Date.now() + ttl };
}

export async function getAccessToken() {
  if (valid(memoryToken)) return memoryToken.token;
  if (externalStore) {
    try {
      const stored = await externalStore.get();
      if (valid(stored)) {
        memoryToken = stored;
        return stored.token;
      }
    } catch (e) {
      console.error("[kis] token store get failed:", e.message);
      Sentry.captureException(e, { tags: { area: "kis-token-store", op: "get" } });
    }
  }
  if (!pendingIssue) {
    // 새로 받은 토큰까지 계속 거부되면 요청마다 발급을 시도해 1분 1회 제한에 걸리므로 간격을 둔다
    if (rejectedToken && Date.now() - lastIssueAt < ISSUE_INTERVAL_MS) {
      throw new KisError("KIS가 토큰을 거부해 재발급을 기다리는 중입니다", { code: "TOKEN_REJECTED" });
    }
    lastIssueAt = Date.now();
    pendingIssue = issueToken()
      .then(async (t) => {
        // KIS가 거부했던 것과 같은 토큰을 다시 주면 일단 믿고 써 본다
        if (t.token === rejectedToken) rejectedToken = null;
        memoryToken = t;
        if (externalStore) {
          await externalStore.set(t).catch((e) => {
            console.error("[kis] token store set failed:", e.message);
            Sentry.captureException(e, { tags: { area: "kis-token-store", op: "set" } });
          });
        }
        return t;
      })
      .finally(() => {
        pendingIssue = null;
      });
  }
  return (await pendingIssue).token;
}

/** KIS가 거부한 토큰을 버린다. 그사이 다른 요청이 새 토큰을 받아 두었으면 그대로 둔다 */
function rejectToken(token) {
  rejectedToken = token;
  if (memoryToken?.token === token) memoryToken = null;
}

// ---- 속도 제한 ---------------------------------------------------------------
// 인스턴스 단위로 호출 간격을 고르게 벌린다 (몰아서 보내면 초 단위 한도 안이어도 EGW00201이 난다).
// 서버 쪽 제한은 앱키 단위라 여러 인스턴스가 동시에 돌 수 있으므로 여유를 둔다.
const MAX_PER_SEC = Number(process.env.KIS_MAX_PER_SEC || 8);
const GAP_MS = Math.ceil(1000 / MAX_PER_SEC);
let nextSlot = 0;

async function throttle() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + GAP_MS;
  if (at > now) await sleep(at - now);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- GET 호출 ----------------------------------------------------------------
/**
 * KIS GET 시세 API 호출. 성공하면 응답 본문(JSON)을 돌려준다.
 * @param {string} path  예: /uapi/domestic-stock/v1/quotations/inquire-price
 * @param {string} trId  예: FHKST01010100
 * @param {Record<string,string>} params
 * @param {{trCont?: string}} [opts]
 */
export async function kisGet(path, trId, params, { trCont = "" } = {}) {
  const { appKey, appSecret, baseUrl } = config();
  const url = `${baseUrl}${path}?${new URLSearchParams(params)}`;
  let tokenRetried = false;

  for (let attempt = 0; ; attempt++) {
    const token = await getAccessToken();
    await throttle();
    const res = await fetch(url, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        authorization: `Bearer ${token}`,
        appkey: appKey,
        appsecret: appSecret,
        tr_id: trId,
        tr_cont: trCont,
        custtype: "P",
      },
      cache: "no-store",
    });
    const body = await res.json().catch(() => ({}));

    // 초당 거래건수 초과 → 잠깐 쉬고 재시도
    if (body.msg_cd === "EGW00201" && attempt < 5) {
      await sleep(400 * (attempt + 1) + Math.floor(Math.random() * 200));
      continue;
    }
    // 토큰 거부 → 그 토큰을 버리고 다른 인스턴스가 저장한 새 토큰이나 새로 발급한 토큰으로 한 번만 재시도
    if (TOKEN_REJECTED.has(body.msg_cd) || res.status === 401) {
      rejectToken(token);
      if (!tokenRetried) {
        tokenRetried = true;
        continue;
      }
    }
    if (!res.ok || (body.rt_cd !== undefined && body.rt_cd !== "0")) {
      throw new KisError(`${trId} 실패: ${body.msg1 || res.status}`, {
        code: body.msg_cd,
        status: res.status,
        trId,
      });
    }
    body.trCont = res.headers.get("tr_cont") || "";
    return body;
  }
}

// 테스트용
export function __resetForTest() {
  memoryToken = null;
  externalStore = null;
  pendingIssue = null;
  rejectedToken = null;
  lastIssueAt = 0;
  nextSlot = 0;
}
