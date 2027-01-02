/** User-Agent에서 목록에 보일 기기 이름. 원문은 저장하지 않는다 */
export function deviceName(userAgent) {
  const ua = userAgent || "";
  if (/iPhone/.test(ua)) return "아이폰";
  if (/iPad/.test(ua)) return "아이패드";
  if (/Android/.test(ua)) return "Android 기기";
  if (/Macintosh/.test(ua)) return "Mac 또는 아이패드"; // 아이패드도 기본 설정에서는 Mac으로 표시한다
  if (/Windows/.test(ua)) return "Windows PC";
  return "기타 기기";
}
