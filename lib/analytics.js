// Vercel Web Analytics로 보내기 전 이벤트 정리 (#29).
// 로그인 콜백의 code, 검색어 같은 쿼리스트링·해시는 보내지 않고 경로만 남긴다.
export function stripQuery(event) {
  try {
    const url = new URL(event.url);
    url.search = "";
    url.hash = "";
    return { ...event, url: url.toString() };
  } catch {
    return event;
  }
}
