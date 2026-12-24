/** 요청 본문의 JSON 객체. JSON이 아니거나 null처럼 객체가 아니면 빈 객체를 준다 */
export async function readJsonObject(request) {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" ? body : {};
}
