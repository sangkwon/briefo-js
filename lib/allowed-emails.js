/** ALLOWED_EMAILS(쉼표 구분)가 있으면 그 주소만, 비어 있으면 모두 허용 */
export function isAllowedEmail(email) {
  const list = (process.env.ALLOWED_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return !list.length || list.includes(String(email || "").trim().toLowerCase());
}
