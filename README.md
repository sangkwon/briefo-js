# Briefo.js

국내·해외 시세 대시보드와 시세 API. 로그인한 사용자마다 관심종목을 따로 관리합니다.
[stock-viewer](https://github.com/sangkwon/stock-viewer)(Python·KRX·Slack)를 Next.js로 새로 만든 버전이고, Slack 리포트는 없습니다.

![Briefo 대시보드: AI 시황 브리핑, 국내·해외 지수와 관심종목 카드](docs/images/dashboard.png)

- **데이터**: 한국투자증권 Open API(KIS). KIS에 없는 항목(금·브렌트유·미국채 금리, KIS 조회 실패 시 해외지수)만 야후 파이낸스로 보조합니다. 카드 오른쪽 아래에 출처가 표시됩니다.
- **인증·DB**: Supabase (이메일 로그인 링크, Postgres + RLS)
- **배포**: Vercel (서울 리전 `icn1`)

## 사용 형태

### 웹 대시보드

브라우저에서 https://briefo-js.vercel.app 에 이메일 링크로 로그인하면 국내 지수(시장 순매수 포함), 국내·해외 관심종목, 해외 지수, 환율·원자재·금리를 한 화면에서 봅니다. 로그인하지 않으면 지수·지표만 읽기 전용으로 보여주고, 관심종목 편집·연동을 누르면 로그인을 안내합니다. 장중에는 1분, 장외에는 10분마다 자동으로 갱신되고, 위쪽의 "○시 ○분 기준" 시각을 누르면 바로 갱신됩니다(홈화면 앱에서는 화면을 당겨도 됩니다). 관심종목은 사용자마다 따로 추가·정렬·삭제합니다. 카드를 누르면 네이버페이 증권 종목 페이지가 열립니다.

### 웹앱 (Dock·앱 설치)

같은 대시보드를 브라우저 탭 없이 독립 창 앱으로 씁니다. 웹앱 매니페스트와 아이콘이 들어 있어 별도 설치 파일이 필요 없습니다.

- Chrome·Edge: 주소창의 설치 아이콘 또는 메뉴의 "앱으로 설치"
- Safari(macOS Sonoma 이상): 파일 → "Dock에 추가"
- 아이폰 Safari: 공유 → "홈 화면에 추가"

아이폰 홈화면 앱은 Safari와 로그인 정보를 공유하지 않아 메일 링크로 로그인할 수 없습니다. 컴퓨터에서 로그인한 대시보드의 **연동 → 아이폰**에서 코드를 만들고, 8자리 코드를 앱의 로그인 화면에 입력하세요. 코드는 5분 동안 한 번만 쓸 수 있습니다. 연결한 기기는 같은 창에서 보고 하나씩 해제할 수 있으며, 해제한 기기는 최대 1시간 안에 로그아웃됩니다.

### macOS 메뉴바 (SwiftBar)

[SwiftBar](https://github.com/swiftbar/SwiftBar)(또는 xbar) 플러그인으로 국내·미국 지수와 개인 관심종목을 항상 함께 표시합니다. 해외지수는 S&P 500, 나스닥 100, 다우존스이며 1분마다 갱신됩니다. 상승은 빨강, 하락은 파랑입니다. 설치와 토큰 설정은 [tools/swiftbar/README.md](tools/swiftbar/README.md)를 보세요.

### 안드로이드 위젯

홈 화면에서 코스피·S&P500·나스닥 100과 내 관심종목(가격, 등락률, 당일 그래프)을 봅니다. 15분쯤마다 갱신되고 새로고침 버튼으로 바로 갱신할 수 있습니다. 대시보드의 **연동 → 안드로이드 위젯**에서 만든 코드를 앱에 한 번 입력해 연결합니다. 빌드와 설치는 [android/README.md](android/README.md)를 보세요.

## 화면과 API

| 경로 | 인증 | 내용 |
|---|---|---|
| `/` | 선택 | 로그아웃 상태에서는 지수·지표만. 로그인하면 전체 대시보드: 국내 지수(+시장 순매수), 국내/해외 관심종목, 해외 지수, 글로벌 지표. 장중 1분·장외 10분마다 갱신 |
| `/login` | – | 이메일로 로그인 링크 받기, 일회용 코드로 로그인 |
| `GET /api/quotes` | 로그인 | 대시보드 JSON (공통 섹션 + 본인 관심종목) |
| `GET/POST/PUT/DELETE /api/watchlist` | 로그인 | 관심종목 조회/추가(`{market:"KR"|"US", symbol}`)/정렬(`{ids}`)/삭제(`?id=`) |
| `GET /api/market` | 없음 | 로그아웃 화면용 JSON (지수·지표만, CDN 30초 캐시) |
| `GET /api/plain` | 선택 (메뉴바 토큰) | 스크립트·AI 에이전트용 평문 시세. 기본 관심종목 기준이며, `Authorization: Bearer brf_…`(메뉴바 토큰)를 보내면 그 계정의 관심종목, `?symbols=005930,NVDA` 처럼 적으면 그 종목(국내 6자리 코드·미국 티커, 최대 20개, 토큰 불필요, 토큰보다 우선). 끝의 `FLOW_` 섹션에 코스피·코스닥과 국내 종목의 외국인·기관·개인 순매수(당일 장중 + 최근 5거래일, 억원). `?lite=1` 이면 지수·지표(`KR_INDEX`, `US_INDEX`, `MACRO`)만 빠르게, `?sections=KR_INDEX,MACRO` 처럼 골라 받기도 가능(`KR_STOCK`, `US_STOCK`, `FLOW` 포함) |
| `GET/POST/DELETE /api/swiftbar-token` | 로그인 | 개인 관심종목을 SwiftBar에서 읽을 수 있는 단일 읽기 전용 토큰 생성·상태 확인·폐기 |
| `POST /api/login-code` | 로그인 | 아이폰 홈화면 앱용 일회용 로그인 코드 발급 (5분, 계정당 하나) |
| `POST /api/login-code/redeem` | 일회용 코드 | 코드(`{code}`)를 로그인 세션 쿠키로 교환. 접속 주소마다 10분에 10번까지 |
| `GET/DELETE /api/login-devices` | 로그인 | 일회용 코드로 로그인한 내 기기 목록 조회·연결 해제(`?id=`) |
| `POST /api/widget/connect` | 일회용 코드 | 코드(`{code, name}`)를 이 기기의 안드로이드 위젯 토큰으로 교환. 시도 제한은 로그인 코드와 같이 센다 |
| `GET/DELETE /api/widget` | 위젯 토큰 | 위젯용 JSON(코스피·S&P 500·나스닥 100, 관심종목과 당일 그래프) 조회, 이 기기의 연결 해제 |
| `GET/DELETE /api/widget-devices` | 로그인 | 위젯을 연결한 내 기기 목록 조회·연결 해제(`?id=`) |
| `GET /api/menubar` | 메뉴바 토큰 | 토큰 소유자의 국내·미국 지수와 개인 관심종목을 평문으로 조회 |
| `/manifest.webmanifest` | 없음 | 웹앱 매니페스트. Chrome "앱으로 설치"·Safari "Dock에 추가"로 독립 창 앱처럼 사용 |

관심종목 추가 시 KIS 종목정보 API로 코드를 확인하고 이름을 붙입니다. 국내는 6자리 코드, 미국은 티커(NAS→NYS→AMS 순으로 거래소 탐색).

## 구조

```
app/                 페이지와 API 라우트 (Next.js 16 App Router)
proxy.js             세션 갱신 + 비로그인 페이지 요청을 /login 으로 (/ 는 제외)
lib/kis/client.js    KIS 토큰·호출 제한·재시도
lib/kis/quotes.js    KIS 시세 API 래퍼 (국내/해외 현재가, 분봉, 일봉, 투자자, 종목정보)
lib/kis/parse.js     KIS 응답 → 공통 시세 형태 (테스트 대상)
lib/market.js        카드 조립, 캐시
lib/catalog.js       공통 섹션(지수·지표) 목록, 기본 관심종목
android              안드로이드 홈 화면 위젯 (Kotlin, Jetpack Glance, /api/widget 기기별 토큰)
tools/swiftbar       macOS 메뉴바 플러그인 (SwiftBar/xbar, /api/menubar 읽기 전용 토큰)
supabase/migrations  DB 스키마 (관심종목, KIS 공유 토큰, 메뉴바 토큰 해시, 일회용 로그인 코드 해시, 연결 기기, 위젯 토큰 해시)
```

### KIS 호출에 관한 메모

장애가 났을 때 확인·복구 절차는 [장애 대응 런북](docs/runbook.md)에 있습니다.

- 접근 토큰은 24시간 유효하고 발급은 1분에 1회로 제한됩니다. 서버리스 인스턴스마다 새로 받지 않도록 Supabase `kis_token` 테이블(서버 전용)에 공유합니다.
- 초당 호출 제한(실전 20건/초)을 넘지 않게 인스턴스당 기본 8건/초(`KIS_MAX_PER_SEC`로 조정)로 간격을 벌리고, `EGW00201`은 재시도합니다.
- 전일 대비는 KIS가 주는 값을 그대로 씁니다. stock-viewer에서 야후 전일 종가 보정에 쓰던 로직은 필요 없습니다.
- 종목 시세는 60초, 분봉은 3분, 순매수는 5분, 해외 일봉은 5분 캐시합니다. 조회 실패 시 직전 값이 있으면 "지연"으로 표시합니다.

## 설정

### 1. Supabase

1. Vercel 프로젝트 → **Storage / Marketplace → Supabase** 연결(환경변수 자동 등록) 또는 supabase.com에서 프로젝트 생성 후 키를 직접 등록
2. Supabase 대시보드 **SQL Editor**에서 `supabase/migrations/`의 마이그레이션 파일을 번호 순서대로 실행 (이미 적용한 파일은 건너뜀)
3. **Authentication → URL Configuration**
   - Site URL: `https://<배포주소>`
   - Redirect URLs: `https://<배포주소>/auth/callback`, `http://localhost:3000/auth/callback`
4. (권장) 혼자 또는 지인만 쓸 거면 `ALLOWED_EMAILS` 지정

Supabase 기본 메일 발송은 시간당 몇 통으로 제한됩니다. 사용자가 늘면 Authentication → SMTP 설정을 하세요.

### 2. 환경변수

`.env.example` 참고. 로컬은 `.env.local`, Vercel은 프로젝트 환경변수에 넣습니다. 비밀값은 커밋하지 않습니다.

Google Analytics를 사용하려면 GA4 측정 ID를 `NEXT_PUBLIC_GA_MEASUREMENT_ID`에 설정하세요. 값이 없으면 스크립트를 로드하지 않습니다.

### 3. 로컬 실행

```bash
npm install
cp .env.example .env.local   # 값 채우기
npm run dev                  # http://localhost:3000
npm test                     # 단위 테스트
```

## 해외지수 코드

`lib/catalog.js`의 KIS 해외지수 코드(`SPX`, `NDX`, `.DJI`, `SOX`, 환율 `FX@KRW`)는 실제 키로 조회해 확인했습니다(2026-12-09). KIS 조회가 실패하면 해당 카드는 자동으로 야후 값으로 표시됩니다(출처 "Yahoo").

## 주의

투자 조언이 아닌 개인용 참고 도구입니다. 시세는 지연·누락될 수 있습니다.
