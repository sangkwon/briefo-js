import { describe, it, expect } from "vitest";
import { deployVersion, prNumberFromMessage } from "@/lib/version";

const SHA = "3aa5602d1f0e9c8b7a6543210fedcba987654321";

describe("prNumberFromMessage", () => {
  it("머지 커밋", () => {
    expect(prNumberFromMessage("Merge pull request #24 from sangkwon/issue-18-symbol-search\n\n#18 ...")).toBe(24);
  });
  it("스쿼시 머지: 첫 줄 끝의 (#N)", () => {
    expect(prNumberFromMessage("#18 종목 검색 추가 (#24)\n\n본문 (#3)")).toBe(24);
  });
  it("PR 번호가 없거나 본문에만 있으면 null", () => {
    expect(prNumberFromMessage("#18 종목 검색 추가")).toBeNull();
    expect(prNumberFromMessage("직접 푸시\n\nMerge pull request #9")).toBeNull();
    expect(prNumberFromMessage("이슈 #12 수정")).toBeNull();
    expect(prNumberFromMessage(undefined)).toBeNull();
  });
});

describe("deployVersion", () => {
  it("Vercel 밖(로컬)은 dev", () => {
    expect(deployVersion({})).toEqual({ label: "dev", commit: null });
  });
  it("운영: 머지 커밋의 PR 번호 · 짧은 해시", () => {
    const env = { VERCEL: "1", VERCEL_GIT_COMMIT_SHA: SHA, VERCEL_GIT_COMMIT_MESSAGE: "Merge pull request #24 from x/y", VERCEL_GIT_PULL_REQUEST_ID: "" };
    expect(deployVersion(env)).toEqual({ label: "PR #24 · 3aa5602", commit: SHA });
  });
  it("프리뷰: PR ID가 있으면 (preview)", () => {
    const env = { VERCEL: "1", VERCEL_GIT_COMMIT_SHA: SHA, VERCEL_GIT_COMMIT_MESSAGE: "#25 버전 표시", VERCEL_GIT_PULL_REQUEST_ID: "26" };
    expect(deployVersion(env)).toEqual({ label: "PR #26 (preview) · 3aa5602", commit: SHA });
  });
  it("PR 번호를 못 찾으면 해시만, 해시도 없으면 unknown", () => {
    expect(deployVersion({ VERCEL: "1", VERCEL_GIT_COMMIT_SHA: SHA, VERCEL_GIT_COMMIT_MESSAGE: "직접 푸시" }).label).toBe("3aa5602");
    expect(deployVersion({ VERCEL: "1" })).toEqual({ label: "unknown", commit: null });
  });
});
