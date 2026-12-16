"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { stripQuery } from "@/lib/analytics";

// 접속 통계 (#29, #43). 측정 ID가 있을 때만 GA를 로드하고, 쿼리스트링과 해시는 보내지 않는다.
export default function WebAnalytics() {
  const pathname = usePathname();
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const lastPathname = useRef(pathname);

  useEffect(() => {
    if (!gaId || lastPathname.current === pathname) return;
    if (typeof window.gtag !== "function") {
      console.error("Google Analytics was configured but gtag was not initialized.");
      return;
    }

    window.gtag("event", "page_view", {
      page_path: pathname,
      page_location: `${window.location.origin}${pathname}`,
    });
    lastPathname.current = pathname;
  }, [gaId, pathname]);

  return <Analytics beforeSend={stripQuery} />;
}
