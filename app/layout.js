import { Geist } from "next/font/google";
import "./globals.css";
import WebAnalytics from "./components/web-analytics";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });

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
      </body>
    </html>
  );
}
