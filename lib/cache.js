// 2단 캐시 (#17)
// 1차: 인스턴스 메모리 Map. 같은 키의 동시 요청은 한 번만 실행한다.
// 2차: Vercel Runtime Cache(@vercel/functions getCache). 인스턴스끼리 공유해 새 인스턴스도 KIS를 다시 부르지 않는다.
//      Vercel이 아닌 환경(로컬·테스트)이거나 호출이 실패하면 메모리 캐시만으로 동작한다.
// 신선도는 값과 함께 저장한 at(가져온 시각)과 호출 시점의 ttlMs로 판단한다. 그래서 장 상태에 따라 ttl이 바뀌어도
// 이미 저장된 값에 바로 반영된다. Runtime Cache 자체의 만료(ttl)는 그보다 넉넉히 잡아, KIS 실패 시 직전 값을 줄 수 있게 한다.
import { getCache } from "@vercel/functions";

const PREFIX = "briefo:"; // Hobby는 팀의 모든 프로젝트가 Runtime Cache를 공유한다
const SHARED_GRACE_SEC = 60 * 60; // 신선 기간이 지나도 이만큼은 남겨 두어 실패 시 대체값으로 쓴다
const WARN_EVERY_MS = 60 * 1000;

const store = new Map(); // key -> { at, value, promise }
let shared; // undefined: 아직 결정 안 함, null: 사용 안 함
let lastWarn = 0;

function warn(msg, e) {
  const now = Date.now();
  if (now - lastWarn < WARN_EVERY_MS) return;
  lastWarn = now;
  console.warn(`[cache] ${msg}:`, e && e.message ? e.message : e);
}

function sharedCache() {
  if (shared !== undefined) return shared;
  shared = null;
  if (!process.env.VERCEL) return shared; // 로컬 개발·테스트: getCache는 메모리 대체본을 쓰므로 의미가 없다
  try {
    shared = getCache();
  } catch (e) {
    warn("Runtime Cache를 쓸 수 없어 메모리 캐시만 사용", e);
  }
  return shared;
}

async function sharedGet(key) {
  const c = sharedCache();
  if (!c) return null;
  try {
    const v = await c.get(PREFIX + key);
    return v && typeof v === "object" && typeof v.at === "number" && v.value !== undefined ? v : null;
  } catch (e) {
    warn(`get 실패 (${key})`, e);
    return null;
  }
}

async function sharedSet(key, entry, ttlMs) {
  const c = sharedCache();
  if (!c) return;
  try {
    await c.set(PREFIX + key, entry, { ttl: Math.ceil(ttlMs / 1000) + SHARED_GRACE_SEC, name: PREFIX + key });
  } catch (e) {
    warn(`set 실패 (${key})`, e);
  }
}

const isFresh = (entry, ttlMs, now = Date.now()) => entry?.value !== undefined && now - entry.at < ttlMs;

export async function cached(key, ttlMs, fn) {
  const hit = store.get(key);
  if (isFresh(hit, ttlMs)) return hit.value;
  if (hit?.promise) return hit.promise;
  const promise = (async () => {
    const remote = await sharedGet(key);
    if (isFresh(remote, ttlMs)) {
      store.set(key, { at: remote.at, value: remote.value });
      return remote.value;
    }
    let value;
    try {
      value = await fn();
    } catch (e) {
      // 실패하면 직전 값(메모리·공유 캐시 중 최근 것)이 있으면 그걸 쓰고(오래된 값 표시), 없으면 에러
      const prev = [hit, remote].filter((x) => x?.value !== undefined).sort((a, b) => b.at - a.at)[0];
      if (prev) {
        store.set(key, { at: prev.at, value: prev.value });
        return { ...prev.value, stale: true };
      }
      store.delete(key);
      throw e;
    }
    const at = Date.now();
    store.set(key, { at, value });
    await sharedSet(key, { at, value }, ttlMs);
    return value;
  })();
  store.set(key, { ...hit, promise });
  return promise;
}

export function __clearCache() {
  store.clear();
  shared = undefined;
  lastWarn = 0;
}
