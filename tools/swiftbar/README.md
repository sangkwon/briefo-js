# Briefo 메뉴바 플러그인 (SwiftBar / xbar)

`briefo.1m.js` 는 1분마다 Briefo의 개인별 메뉴바 API(`/api/menubar`)를 읽어
macOS 메뉴바에 대표 지수 한 줄을, 드롭다운에 국내·미국 지수와 개인 관심종목을 항상 함께 보여줍니다.
상승은 빨강, 하락은 파랑(대시보드와 같은 국내 관례), 실패하면 메뉴바에 ⚠ 가 뜹니다.
Node 18 이상만 있으면 되고 외부 패키지는 쓰지 않습니다.

해외지수는 S&P 500, 나스닥 100, 다우존스입니다. 시간이나 요일에 따라 표시 항목을 바꾸지 않습니다.

## 설치 (SwiftBar)

```bash
brew install --cask swiftbar
```

처음 실행할 때 플러그인 폴더를 고릅니다(예: `~/SwiftBar`). 그 폴더에 이 파일을 심볼릭 링크로 넣고 실행 권한을 줍니다.

```bash
chmod +x ~/work/briefo/tools/swiftbar/briefo.1m.js
ln -s ~/work/briefo/tools/swiftbar/briefo.1m.js ~/SwiftBar/briefo.1m.js
```

SwiftBar 메뉴의 **Refresh All** 을 누르면 바로 나타납니다. 파일 이름의 `1m` 이 갱신 주기입니다(`30s`, `5m` 등으로 바꿔도 됨).

## 설정

| 환경변수 | 기본값 | 뜻 |
| --- | --- | --- |
| `BRIEFO_URL` | `https://briefo-js.vercel.app` | Briefo 주소 (로컬 개발: `http://localhost:3000`) |
| `BRIEFO_TOKEN` | – | Briefo 대시보드의 **연동 → macOS 메뉴바**에서 발급한 읽기 전용 토큰 |
| `BRIEFO_MENUBAR` | `KOSPI;S&P 500` | 메뉴바에 보일 항목 이름 또는 심볼, `;` 구분 (예: `KOSPI;삼성전자;S&P 500;NVDA`) |

SwiftBar 는 플러그인 메뉴의 환경변수 설정(`swiftbar.environment`)에서 바꿀 수 있습니다.
먼저 Briefo 대시보드의 **연동 → macOS 메뉴바 → 토큰 만들기**를 누르고, 복사한 값을 플러그인의 `BRIEFO_TOKEN` 변수에 넣으세요. 토큰은 비밀번호처럼 취급하고 공유하지 마세요. 대시보드에서 토큰을 폐기하거나 재발급할 수 있습니다.

터미널에서 출력만 확인하려면 토큰도 환경변수로 전달합니다:

```bash
BRIEFO_URL=http://localhost:3000 BRIEFO_TOKEN=brf_... ./tools/swiftbar/briefo.1m.js
```

## xbar

[xbar](https://xbarapp.com) 에서도 같은 파일을 플러그인 폴더(`~/Library/Application Support/xbar/plugins`)에 링크하면 동작합니다.
설정은 xbar 의 플러그인 변수(`VAR_BRIEFO_URL`, `VAR_BRIEFO_TOKEN`, `VAR_BRIEFO_MENUBAR`)로 합니다.
xbar 는 라이트/다크 두 가지 색 지정(`color=라이트,다크`)을 지원하지 않을 수 있어 색이 단색으로 보일 수 있습니다.

## 문제 해결

- 메뉴바에 아무것도 안 뜨거나 `env: node: No such file or directory` 가 보이면, 앱이 셸의 PATH 를 못 읽은 것입니다.
  첫 줄을 `#!/opt/homebrew/bin/node` 처럼 `which node` 결과의 절대 경로로 바꾸세요.
- 메뉴바 토큰 오류가 보이면 대시보드의 **연동 → macOS 메뉴바**에서 토큰을 재발급하고 SwiftBar 변수도 갱신하세요.
