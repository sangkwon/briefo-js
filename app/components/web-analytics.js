"use client";

import { Analytics } from "@vercel/analytics/next";
import { stripQuery } from "@/lib/analytics";

// 접속 통계 (#29). Vercel 밖(로컬)에서는 개발 모드로 동작해 실제 수집하지 않는다.
export default function WebAnalytics() {
  return <Analytics beforeSend={stripQuery} />;
}
