// 웹 앱 매니페스트 (/manifest.webmanifest). Chrome "앱으로 설치", Safari "Dock에 추가"로 독립 창 앱이 된다.
// 색은 app/globals.css 라이트 테마(--bg, --text)와 맞춘다. 다크 테마는 layout.js viewport.themeColor가 덮는다.
export default function manifest() {
  return {
    id: "/",
    name: "Briefo",
    short_name: "Briefo",
    description: "국내·해외 시세 대시보드",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f7f9",
    theme_color: "#f6f7f9",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
