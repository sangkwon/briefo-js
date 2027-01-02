import "server-only";
import { createHmac, randomBytes } from "node:crypto";

// 아이폰 홈화면 앱 로그인용 일회용 코드 (#80). 헷갈리는 0·O·1·I를 뺀 32자에서 8자리(40비트).
// 5분 안에 대입으로 맞힐 확률이 무시할 만하고, 주소별 시도 횟수도 DB에서 제한한다(0004_login_codes.sql).
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const LENGTH = 8;
export const LOGIN_CODE_TTL_MS = 5 * 60 * 1000;

export function createLoginCode() {
  return Array.from(randomBytes(LENGTH), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** 입력값을 정리한 코드, 형식이 틀리면 null. 소문자·공백·하이픈은 허용한다 */
export function normalizeLoginCode(input) {
  if (typeof input !== "string" || input.length > 32) return null;
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  return code.length === LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

// 코드는 짧아서 단순 해시면 DB가 유출됐을 때 바로 풀린다. 서버 비밀키로 HMAC을 만든다.
function hmac(kind, value) {
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Supabase 비밀키가 없습니다");
  return createHmac("sha256", key).update(`briefo:${kind}:${value}`).digest("hex");
}

export const hashLoginCode = (code) => hmac("login-code", code);
export const hashLoginIp = (ip) => hmac("login-ip", ip || "unknown");
