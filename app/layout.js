import { Geist } from "next/font/google";
import "./globals.css";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });

export const metadata = {
  title: "Briefo",
  description: "국내·해외 시세 대시보드",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
