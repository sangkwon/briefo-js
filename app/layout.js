import { Geist } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import WebAnalytics from "./components/web-analytics";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

export const metadata = {
  title: "Briefo",
  description: "국내·해외 시세 대시보드",
  appleWebApp: { title: "Briefo", statusBarStyle: "default" },
};

// 설치된 웹앱 창 제목줄 색 (globals.css --bg 와 같은 값)
export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1115" },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko" className={sans.variable}>
      <body>
        {children}
        <WebAnalytics />
        {gaId ? (
          <>
            <Script id="google-analytics-init" strategy="beforeInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
                window.gtag('js', new Date());
                window.gtag('config', ${JSON.stringify(gaId)}, { send_page_view: false });
                window.gtag('event', 'page_view', {
                  page_path: window.location.pathname,
                  page_location: window.location.origin + window.location.pathname,
                });
              `}
            </Script>
            <Script
              id="google-analytics"
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
              strategy="afterInteractive"
            />
          </>
        ) : null}
      </body>
    </html>
  );
}
