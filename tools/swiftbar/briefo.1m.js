#!/usr/bin/env node
// <xbar.title>Briefo</xbar.title>
// <xbar.version>v1.0</xbar.version>
// <xbar.author>sangkwon</xbar.author>
// <xbar.desc>Briefo 지수와 내 관심종목을 메뉴바에 표시</xbar.desc>
// <xbar.dependencies>node (18+)</xbar.dependencies>
// <xbar.abouturl>https://github.com/sangkwon/briefo-js/tree/main/tools/swiftbar</xbar.abouturl>
// <xbar.var>string(VAR_BRIEFO_URL="https://briefo-js.vercel.app"): Briefo 주소</xbar.var>
// <xbar.var>string(VAR_BRIEFO_TOKEN=""): Briefo 메뉴바 읽기 전용 토큰</xbar.var>
// <xbar.var>string(VAR_BRIEFO_MENUBAR="KOSPI;S&P 500"): 메뉴바에 보일 이름 또는 심볼(; 구분)</xbar.var>
// <swiftbar.environment>[BRIEFO_URL=https://briefo-js.vercel.app, BRIEFO_TOKEN=, BRIEFO_MENUBAR=KOSPI;S&P 500]</swiftbar.environment>
// <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
// <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>
//
// SwiftBar / xbar 메뉴바 플러그인. 외부 의존성 없음.
// 1m 주기로 Briefo의 개인별 메뉴바 시세(/api/menubar)를 읽어
//   메뉴바: 대표 지수 한 줄  (예: KOSPI 5,116.63 ▼4.38%  S&P 7,046.57 ▼2.91%)
//   드롭다운: 현재 시각에 맞는 지수와 개인 관심종목 (상승 빨강 / 하락 파랑)
// 실패하면 메뉴바에 ⚠ 를 띄운다.

const env = process.env;
const BASE = (env.BRIEFO_URL || env.VAR_BRIEFO_URL || "https://briefo-js.vercel.app").replace(/\/+$/, "");
const TOKEN = env.BRIEFO_TOKEN || env.VAR_BRIEFO_TOKEN || "";
const MENUBAR = (env.BRIEFO_MENUBAR || env.VAR_BRIEFO_MENUBAR || "KOSPI;S&P 500")
  .split(/[;,]/)
  .map((s) => s.trim())
  .filter(Boolean);
const { marketForNow } = require("./market-time.cjs");

const SECTION_TITLES = {
  KR_INDEX: "국내 지수",
  KR_STOCK: "국내 관심종목",
  US_INDEX: "미국 지수",
  US_STOCK: "미국 관심종목",
};
const SHORT = { "S&P 500": "S&P", "나스닥 100": "NDX", 다우존스: "DOW", "필라델피아 반도체": "SOX", "원/달러 환율": "USD/KRW" };
const COLOR = { up: "#d92d20,#f04438", down: "#1d4ed8,#4f8bff" }; // 라이트,다크 (globals.css --up/--down)
const MONO = "font=Menlo size=12";

/** /api/menubar 평문 → { asOf, rows: [{section,name,symbol,price,change,pct,state,source,error}] } */
function parsePlain(text) {
  let asOf = null;
  const rows = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("AS_OF ")) asOf = line.slice(6).trim();
    if (!line || line.startsWith("#") || /^[A-Z_]+ /.test(line)) continue; // AS_OF, SOURCE, FIELDS ...
    const f = line.split("|");
    if (f.length < 4) continue;
    const [section, name, symbol] = f;
    if (f[3] === "ERROR") rows.push({ section, name, symbol, error: f.slice(4).join(" ") });
    else rows.push({ section, name, symbol, price: f[3], change: f[4], pct: f[5], state: f[10], source: f[11] });
  }
  return { asOf, rows };
}

const sign = (s) => (s?.startsWith("+") ? 1 : s?.startsWith("-") ? -1 : 0);
const arrow = (s) => ["▼", "", "▲"][sign(s) + 1];
const pctText = (r) => `${arrow(r.pct)}${(r.pct || "").replace(/^[+-]/, "")}%`;
const color = (r) => (sign(r.pct) > 0 ? ` color=${COLOR.up}` : sign(r.pct) < 0 ? ` color=${COLOR.down}` : "");

// 한글은 2칸으로 세서 고정폭 정렬
const width = (s) => [...s].reduce((n, ch) => n + (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 2 : 1), 0);
const padEnd = (s, w) => s + " ".repeat(Math.max(0, w - width(s)));
const padStart = (s, w) => " ".repeat(Math.max(0, w - width(s))) + s;

function render({ asOf, rows }) {
  const out = [];
  const pick = MENUBAR.map((n) => rows.find((r) => r.name === n || r.symbol === n)).filter((r) => r && !r.error);
  const head = pick.map((r) => `${SHORT[r.name] || r.name} ${r.price} ${pctText(r)}`).join("  ");
  const anyError = rows.some((r) => r.error);
  out.push(`${anyError ? "⚠ " : ""}${head || "Briefo"} | size=12`);
  out.push("---");

  const nameW = Math.max(...rows.map((r) => width(r.name)));
  const priceW = Math.max(...rows.map((r) => width(r.price || "")));
  const chgW = Math.max(...rows.map((r) => width(r.change || "")));
  for (const [section, title] of Object.entries(SECTION_TITLES)) {
    const items = rows.filter((r) => r.section === section);
    if (!items.length) continue;
    out.push(`${title} | size=11 color=#6b7280`);
    for (const r of items) {
      if (r.error) {
        out.push(`${padEnd(r.name, nameW)}  ⚠ 오류 | ${MONO} color=#b54708 tooltip="${r.error.replace(/[|"]/g, " ")}"`);
        continue;
      }
      const open = r.state === "OPEN" ? " •" : "";
      const text = `${padEnd(r.name, nameW)}  ${padStart(r.price, priceW)}  ${padStart(r.change, chgW)}  ${padStart(pctText(r), 8)}${open}`;
      out.push(`${text} | ${MONO}${color(r)} href=${BASE}/`);
    }
  }
  out.push("---");
  if (asOf) out.push(`기준 ${asOf.replace("T", " ").replace(" Asia/Seoul", " KST")}  (• 장중) | size=11 color=#6b7280`);
  out.push(`대시보드 열기 | href=${BASE}/`);
  out.push("새로고침 | refresh=true");
  return out.join("\n");
}

function renderError(message) {
  return [
    "⚠ Briefo | size=12",
    "---",
    `시세를 불러오지 못함: ${message.replace(/\|/g, " ")} | color=#b54708`,
    "---",
    `대시보드 열기 | href=${BASE}/`,
    "새로고침 | refresh=true",
  ].join("\n");
}

async function main() {
  try {
    if (!TOKEN) throw new Error("대시보드의 메뉴바 연동에서 토큰을 만들어 BRIEFO_TOKEN에 설정하세요");
    const market = marketForNow();
    const res = await fetch(`${BASE}/api/menubar?market=${market}`, {
      headers: { authorization: `Bearer ${TOKEN}` },
      signal: AbortSignal.timeout(20_000),
      redirect: "follow",
    });
    if (res.status === 401) throw new Error("메뉴바 토큰이 유효하지 않습니다. 대시보드에서 토큰을 재발급하세요");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parsePlain(await res.text());
    if (!parsed.rows.length) throw new Error("빈 응답");
    console.log(render(parsed));
  } catch (e) {
    console.log(renderError(e?.name === "TimeoutError" ? "시간 초과" : e?.message || String(e)));
  }
}

main();
