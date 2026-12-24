# 장애 대응 런북

운영에 문제가 생겼을 때 보는 문서입니다. 값은 2026-12-24 기준 코드와 공식 문서에서 확인했습니다.

이 저장소는 공개입니다. 대시보드 주소, 프로젝트 ID, 계정, 키·토큰 값은 여기에 적지 마세요.

## 먼저 볼 것

1. 직전에 배포했다면 원인을 찾기 전에 [롤백](#vercel-배포-롤백)부터 검토합니다. 대시보드 제목 옆에 지금 배포된 PR 번호와 커밋이 나옵니다.
2. 공개 API로 범위를 좁힙니다. 로그인 없이 조회할 수 있습니다. 응답은 CDN에 30초(갱신 중에는 최대 60초 더) 남습니다.

   ```bash
   curl -s 'https://briefo-js.vercel.app/api/plain?lite=1'
   ```

3. 결과에 따라 이동합니다.

| 증상 | 의심할 곳 |
|---|---|
| 국내 지수·종목만 오류 또는 "지연" | [KIS 토큰](#kis-토큰), [KIS 호출 제한](#kis-호출-제한) |
| 해외지수 출처가 "Yahoo"로 바뀜 | KIS 해외지수 조회 실패. 야후로 대체된 상태라 급하지 않음(다우존스는 원래 야후) |
| 시세는 되는데 로그인·관심종목이 안 됨 | [Supabase](#supabase-장애와-로그인-메일) |
| AI 브리핑·등락 이유만 안 됨 | [Sentry 알림](#sentry-알림을-받았을-때)의 `briefing`, `movers` |
| 모든 페이지가 5xx | Vercel 배포 상태와 런타임 로그, [롤백](#vercel-배포-롤백) |

외부 장애는 [Vercel 상태](https://www.vercel-status.com), [Supabase 상태](https://status.supabase.com), [KIS Developers](https://apiportal.koreainvestment.com) 공지에서 확인합니다.

"지연" 표시는 KIS 조회가 실패해 직전 값을 보여 주는 상태입니다. 직전 값은 캐시 시간이 지난 뒤에도 공유 캐시에 1시간 더 남습니다.

## KIS 토큰

- 접근 토큰은 24시간 유효하고, 발급은 1분에 1회로 제한됩니다.
- 발급한 토큰은 Supabase `kis_token` 테이블(행 하나, 서버 전용)에 저장해 인스턴스끼리 공유합니다. 인스턴스 메모리 → `kis_token` → 새로 발급 순서로 찾고, 만료 10분 전부터는 새로 발급합니다.
- KIS가 토큰을 거부하면(`EGW00121` 유효하지 않은 토큰, `EGW00123` 만료, HTTP 401) 그 토큰은 `kis_token`에 남아 있어도 다시 쓰지 않습니다. 다른 인스턴스가 저장한 새 토큰이 있으면 그것을, 없으면 새로 발급한 토큰을 저장하고 한 번 재시도합니다. 보통은 손댈 필요가 없습니다.
- 새 토큰까지 계속 거부되면 인스턴스마다 1분에 한 번만 다시 발급하고, 그사이에는 "KIS가 토큰을 거부해 재발급을 기다리는 중입니다" 오류를 냅니다. 이때는 아래 순서로 확인합니다.

### 복구

1. Vercel 환경변수 `KIS_APP_KEY`, `KIS_APP_SECRET`, `KIS_ENV`가 맞는지 확인합니다. 앱키를 재발급했다면 값을 바꾸고 다시 배포합니다.
2. Supabase SQL Editor에서 토큰 상태를 봅니다. `token` 열은 조회하지 않습니다.

   ```sql
   select expires_at, updated_at from public.kis_token where id = 1;
   ```

3. 앱키가 맞는데도 몇 분 넘게 복구되지 않으면 저장된 토큰을 지웁니다. 다음 요청 때 새로 발급됩니다.

   ```sql
   delete from public.kis_token where id = 1;
   ```

4. 1분 넘게 기다린 뒤 `/api/plain?lite=1`을 다시 조회합니다. 토큰 발급 실패가 이어지면 1분 1회 제한에 걸린 것일 수 있으니 반복 호출을 멈추고 기다립니다.
5. 그래도 일부 요청만 실패하면 예전 토큰을 메모리에 든 인스턴스가 남은 것입니다. Vercel에서 현재 배포를 Redeploy 해 인스턴스를 바꿉니다.

`kis_token`을 읽거나 쓰지 못하면 인스턴스마다 토큰을 따로 발급해 1분 1회 제한에 걸리기 쉽습니다. Sentry에 `area: kis-token-store`로 올라오며, `SUPABASE_SECRET_KEY`(또는 `SUPABASE_SERVICE_ROLE_KEY`)와 Supabase 상태를 확인합니다.

## KIS 호출 제한

- 제한은 앱키 단위로 실전 20건/초입니다. 같은 앱키를 쓰는 다른 프로그램도 함께 셉니다.
- 앱은 인스턴스마다 호출 간격을 고르게 벌립니다. 속도는 환경변수 `KIS_MAX_PER_SEC`이고, **값이 없으면 코드 기본값은 8건/초**입니다. 인스턴스끼리는 조율하지 않아 여러 개가 동시에 뜨면 합계가 한도를 넘을 수 있습니다.
- 초당 건수 초과(`EGW00201`)는 0.4초, 0.8초, 1.2초처럼 간격을 늘리며(최대 0.2초 무작위 추가) 5번까지 재시도합니다. 그래도 실패하면 직전 값이나 오류를 표시합니다.

`EGW00201`이 계속 나면 다음 순서로 봅니다.

1. 같은 앱키를 쓰는 로컬 개발 서버나 다른 프로그램을 끕니다.
2. `KIS_MAX_PER_SEC`를 낮추고 다시 배포합니다. 환경변수는 새 배포부터 적용됩니다.
3. 직전 배포에서 KIS 호출이 늘었거나 [캐시 시간](#캐시-시간)이 짧아졌는지 확인합니다.

위 제한 수치는 코드 주석과 README를 따랐고, KIS 공식 공지 원문으로는 확인하지 못했습니다. 바뀌었는지 의심되면 KIS Developers에서 확인하세요.

## Supabase 장애와 로그인 메일

Supabase가 멈추면 로그인과 관심종목이 안 됩니다. 로그아웃 화면의 지수·지표는 KIS 토큰이 인스턴스 메모리에 있거나 새로 발급되는 동안 계속 나올 수 있습니다.

무료 플랜 프로젝트는 7일 동안 활동이 적으면 일시정지됩니다. 약 1주 전에 소유자에게 경고 메일이 오고, 정지 후 1년 안에는 대시보드의 **Resume project**로 되살릴 수 있습니다([문서](https://supabase.com/docs/guides/platform/free-project-pausing)).

### 로그인 링크가 안 올 때

1. 로그인 화면의 오류 문구를 봅니다.
   - "허용되지 않은 이메일입니다": `ALLOWED_EMAILS`에 없는 주소입니다.
   - "메일 전송 실패: …": 뒤에 붙은 Supabase 오류로 2번과 3번을 구분합니다.
2. **발송 한도**: 기본 메일 발송은 모든 플랜에서 프로젝트 전체 시간당 2통입니다. 같은 사용자는 60초에 한 번만 요청할 수 있습니다([문서](https://supabase.com/docs/guides/auth/rate-limits)). 한도에 걸렸으면 한 시간 기다립니다.
3. **받는 주소**: 기본 메일 발송은 Supabase 프로젝트 팀원 주소로만 보냅니다. 다른 주소는 "Email address not authorized"로 실패합니다([문서](https://supabase.com/docs/guides/auth/auth-smtp)).
4. 오류 없이 "보냈습니다"가 나왔으면 스팸함을 보고, Supabase 대시보드의 Auth 로그를 확인합니다.

팀원이 아닌 사람도 쓰거나 한도가 부족하면 Authentication 설정에서 자체 SMTP를 연결합니다. 연결 직후 한도는 시간당 30통이고 Rate Limits 화면에서 올릴 수 있습니다.

### 링크를 눌러도 로그인되지 않을 때

- "링크가 만료되었거나 다른 브라우저에서 열었습니다": 링크를 요청한 브라우저에서 새 링크로 다시 엽니다.
- 다른 주소(예: localhost)로 이동하면 Authentication → URL Configuration의 Site URL과 Redirect URLs를 확인합니다. 올바른 값은 [README](../README.md#1-supabase)에 있습니다.

## Vercel 배포 롤백

`main`에 머지하면 바로 운영에 배포됩니다. 배포 뒤 문제가 생기면 먼저 되돌리고 원인을 찾습니다.

1. Vercel 프로젝트 첫 화면의 Production Deployment에서 **Instant Rollback**을 누릅니다.
2. 되돌릴 배포를 고르고 **Continue**, 도메인을 확인한 뒤 **Confirm Rollback**을 누릅니다. Hobby 플랜은 바로 직전 운영 배포로만 되돌릴 수 있습니다.
3. 대시보드 제목 옆 버전과 `/api/plain?lite=1`로 되돌아갔는지 확인합니다.

CLI로는 다음과 같이 합니다.

```bash
vercel rollback <직전 운영 배포 주소>
```

롤백할 때 알아 둘 점입니다([문서](https://vercel.com/docs/instant-rollback)).

- **롤백하면 운영 도메인 자동 연결이 꺼집니다.** 이후 `main`에 머지해도 운영에 반영되지 않습니다. 고친 배포가 준비되면 Production Deployment의 **Manage**에서 그 배포를 고르거나 `vercel promote <배포 주소>`를 실행해야 다시 켜집니다.
- 환경변수는 그 배포를 빌드할 때의 값으로 돌아갑니다. 최근에 키를 바꿨다면 롤백한 배포는 예전 키를 씁니다.
- DB는 되돌아가지 않습니다. `supabase/migrations`를 함께 적용한 배포라면 이전 코드가 지금 스키마에서 동작하는지 확인합니다.

코드는 문제가 된 PR을 GitHub에서 Revert 해 정리합니다.

## Sentry 알림을 받았을 때

1. `environment`가 `production`인지 봅니다. `preview`나 `development`면 급하지 않습니다.
2. `release`(커밋 해시)와 처음 발생한 시각이 최근 배포와 겹치면 롤백을 검토합니다.
3. `area` 태그로 영향 범위를 확인합니다.

| `area` | 영향 | 확인할 것 |
|---|---|---|
| `kis-token-store` | KIS 토큰 공유 실패. 시세 전체로 번질 수 있음 | [KIS 토큰](#kis-토큰), Supabase 상태. `op`가 `get`이면 읽기, `set`이면 쓰기 실패 |
| `briefing` | AI 브리핑 카드만 | `GEMINI_API_KEY`, 무료 티어 한도(429), Gemini 지연(제한 40초)·503 |
| `movers` | 등락 이유 한 줄만 | 위와 같음. `op: search-fallback`(warning)은 유료 키 실패로 시세·수급 모드로 대체된 상태. 402면 `GEMINI_SEARCH_API_KEY` 프로젝트의 크레딧 소진 |
| `nl-add` | 말로 관심종목 추가·제거만 | `GEMINI_API_KEY`, 종목 목록 |
| `symbols` | 종목 검색만. 코드 직접 입력은 됨 | KIS 종목 마스터 파일 다운로드(파일당 제한 10초) |
| 없음 | 처리하지 못한 오류 | 스택과 요청 경로, Vercel 런타임 로그 |

종목·지수 카드별 KIS 오류는 카드에 표시할 뿐 Sentry로 보내지 않습니다. 알림이 없어도 시세가 정상이라는 뜻은 아니니 `/api/plain`도 확인합니다.

Vercel 런타임 로그에서는 `[kis]`, `[cache]`, `[holidays]`, `[briefing]`, `[movers]`로 검색합니다.

## 캐시 시간

시세 캐시는 인스턴스 메모리와 Vercel Runtime Cache(인스턴스끼리 공유) 두 단계입니다. 로컬에서는 메모리만 씁니다.

| 대상 | 시간 | 국내 장외 | 위치 |
|---|---|---|---|
| 현재가(국내·미국 종목, 국내 지수) | 60초 | 국내만 30분 | `lib/market.js` |
| 분봉(국내·미국) | 3분 | 국내만 30분 | `lib/market.js` |
| 투자자 순매수(시장·종목, 일별 추이) | 5분 | 30분 | `lib/market.js` |
| 외국인·기관 장중 추정 | 2분 | 30분 | `lib/market.js` |
| 국내 직전 거래일 시세 | 5분 | 30분 | `lib/market.js` |
| 해외 지수·지표 일봉(KIS, 야후) | 5분 | 5분 | `lib/market.js` |
| AI 브리핑·등락 이유 | 30분 | 3시간(미국 정규장 중에는 30분) | `lib/briefing.js` |
| 국내 휴장일 | 12시간(실패하면 10분 뒤 재시도) | 같음 | `lib/holidays.js` |
| 종목 검색 색인 | 12시간(인스턴스 메모리만) | 같음 | `lib/symbols/index.js` |
| `/api/market`, 토큰 없는 `/api/plain` 응답 | 브라우저 30초, CDN 30초 + 갱신 중 60초 | 같음 | `lib/public-cache.js` |

"국내 장외"는 개장일 08:30~18:10(한국시간) 밖과 휴장일입니다. 로그인 사용자의 시세·브리핑 응답은 브라우저와 CDN에 저장하지 않습니다(`private, no-store`).

장외에 국내 시세가 30분까지 그대로인 것은 정상입니다.
