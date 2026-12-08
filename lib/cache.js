// 인스턴스 메모리 캐시. 같은 키의 동시 요청은 한 번만 실행한다.
const store = new Map(); // key -> { at, value, promise }

export async function cached(key, ttlMs, fn) {
  const hit = store.get(key);
  const now = Date.now();
  if (hit?.value !== undefined && now - hit.at < ttlMs) return hit.value;
  if (hit?.promise) return hit.promise;
  const promise = fn()
    .then((value) => {
      store.set(key, { at: Date.now(), value });
      return value;
    })
    .catch((e) => {
      // 실패하면 직전 값이 있으면 그걸 쓰고(오래된 값 표시), 없으면 에러
      if (hit?.value !== undefined) {
        store.set(key, { ...hit, promise: undefined });
        return { ...hit.value, stale: true };
      }
      store.delete(key);
      throw e;
    });
  store.set(key, { ...hit, promise });
  return promise;
}

export function __clearCache() {
  store.clear();
}
