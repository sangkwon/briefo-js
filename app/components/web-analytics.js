"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import { stripQuery } from "@/lib/analytics";

// 접속 통계 (#29, #43). 측정 ID가 있을 때만 GA를 로드하고, 쿼리스트링과 해시는 보내지 않는다.
export default function WebAnalytics() {
  const pathname = usePathname();
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const initialized = useRef(false);
  const lastPathname = useRef(null);

  useEffect(() => {
    if (!gaId) return;

    window.dataLayer = window.dataLayer || [];
    window.gtag =
      window.gtag ||
      ((...args) => {
        window.dataLayer.push(args);
      });

    if (!initialized.current) {
      window.gtag("js", new Date());
      window.gtag("config", gaId, { send_page_view: false });
      initialized.current = true;
    }

    if (lastPathname.current !== pathname) {
      window.gtag("event", "page_view", {
        page_path: pathname,
        page_location: `${window.location.origin}${pathname}`,
      });
      lastPathname.current = pathname;
    }
  }, [gaId, pathname]);

  return (
    <>
      <Analytics beforeSend={stripQuery} />
      {gaId ? (
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
          strategy="afterInteractive"
        />
      ) : null}
    </>
  );
}
