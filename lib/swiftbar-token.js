import "server-only";
import { createHash, randomBytes } from "node:crypto";

export function createSwiftbarToken() {
  return `brf_${randomBytes(32).toString("base64url")}`;
}

export function hashSwiftbarToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function bearerSwiftbarToken(headers) {
  const authorization = headers.get("authorization") || "";
  const match = /^Bearer\s+(brf_[A-Za-z0-9_-]{43})$/i.exec(authorization);
  return match?.[1] || null;
}
