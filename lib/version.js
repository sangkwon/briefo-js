// 대시보드 제목 옆에 보일 배포 버전 (#25). Vercel 시스템 환경 변수(빌드·런타임 모두 제공)로 정한다.
//   운영: "PR #24 · 3aa5602" (머지 커밋 메시지에서 PR 번호)
//   프리뷰: "PR #24 (preview) · 3aa5602" (VERCEL_GIT_PULL_REQUEST_ID)
//   PR 번호를 못 찾으면 짧은 커밋 해시만, Vercel 밖(로컬)은 "dev"

/** 커밋 메시지 첫 줄에서 PR 번호: "Merge pull request #24 from ..." 또는 스쿼시 머지 "제목 (#24)" */
export function prNumberFromMessage(message) {
  const first = String(message || "").split("\n")[0];
  const m = first.match(/^Merge pull request #(\d+)\b/) || first.match(/\(#(\d+)\)\s*$/);
  return m ? Number(m[1]) : null;
}

/** env: process.env 형태. { label, commit } (commit은 전체 해시, 없으면 null) */
export function deployVersion(env = process.env) {
  if (!env.VERCEL) return { label: "dev", commit: null };
  const commit = env.VERCEL_GIT_COMMIT_SHA || null;
  const short = commit ? commit.slice(0, 7) : null;
  const previewPr = /^\d+$/.test(env.VERCEL_GIT_PULL_REQUEST_ID || "") ? Number(env.VERCEL_GIT_PULL_REQUEST_ID) : null;
  const merged = prNumberFromMessage(env.VERCEL_GIT_COMMIT_MESSAGE);
  const pr = previewPr ? `PR #${previewPr} (preview)` : merged ? `PR #${merged}` : null;
  const label = [pr, short].filter(Boolean).join(" · ") || "unknown";
  return { label, commit };
}
