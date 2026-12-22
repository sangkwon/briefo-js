// 로그인과 무관한 공개 시세 응답(/api/plain, /api/market)의 캐시 헤더 (#16, #42)
// - 브라우저·스크립트: 30초 (Cache-Control)
// - Vercel CDN: 30초 신선 + 60초 동안은 오래된 응답을 주면서 뒤에서 갱신 (Vercel-CDN-Cache-Control)
//   Vercel-CDN-Cache-Control은 Vercel CDN만 읽고 브라우저로는 보내지 않는다. Cache-Control에 s-maxage를 쓰면
//   Vercel이 그 값을 소비해 브라우저에는 max-age=0 이 가므로, 두 헤더로 나눠 브라우저 30초 캐시를 유지한다.
//   CDN 캐시 키는 쿼리스트링을 포함한 URL이라 ?lite=1, ?sections=... 는 각각 따로 캐시된다.
// 사용자별 데이터에는 쓰지 말 것 (그쪽은 private, no-store).
export const PUBLIC_CACHE_HEADERS = {
  "cache-control": "public, max-age=30",
  "vercel-cdn-cache-control": "max-age=30, stale-while-revalidate=60",
};
