import "server-only";
import { createHash, randomBytes } from "node:crypto";

// 안드로이드 위젯용 읽기 전용 토큰 (#82). 기기마다 하나씩이고 메뉴바 토큰(brf_)과 섞이지 않는다.

export const createWidgetToken = () => `brw_${randomBytes(32).toString("base64url")}`;

export const hashWidgetToken = (token) => createHash("sha256").update(token).digest("hex");

export function bearerWidgetToken(headers) {
  const match = /^Bearer\s+(brw_[A-Za-z0-9_-]{43})$/i.exec(headers.get("authorization") || "");
  return match?.[1] || null;
}

/** 앱이 보낸 기기 이름(모델명)을 목록에 보일 수 있게 정리한다 */
export function widgetDeviceName(input) {
  const name = typeof input === "string" ? [...input.replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, 40).join("").trim() : "";
  return name || "Android 기기";
}
