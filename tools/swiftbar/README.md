# Briefo 메뉴바 플러그인 (SwiftBar / xbar)

`briefo.1m.js` 는 1분마다 Briefo의 가벼운 평문 시세(`/api/plain?lite=1`, 지수·지표만)를 읽어
macOS 메뉴바에 대표 지수 한 줄을, 드롭다운에 국내·미국 지수와 환율·원자재·금리 전체를 보여줍니다.
상승은 빨강, 하락은 파랑(대시보드와 같은 국내 관례), 실패하면 메뉴바에 ⚠ 가 뜹니다.
Node 18 이상만 있으면 되고 외부 패키지는 쓰지 않습니다.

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
| `BRIEFO_MENUBAR` | `KOSPI;S&P 500` | 메뉴바에 보일 항목 이름 또는 심볼, `;` 구분 (예: `KOSPI;KOSDAQ;원/달러 환율`) |

SwiftBar 는 플러그인 메뉴의 환경변수 설정(`swiftbar.environment`)에서 바꿀 수 있습니다.
터미널에서 출력만 확인하려면:

```bash
BRIEFO_URL=http://localhost:3000 ./tools/swiftbar/briefo.1m.js
```

## xbar

[xbar](https://xbarapp.com) 에서도 같은 파일을 플러그인 폴더(`~/Library/Application Support/xbar/plugins`)에 링크하면 동작합니다.
설정은 xbar 의 플러그인 변수(`VAR_BRIEFO_URL`, `VAR_BRIEFO_MENUBAR`)로 합니다.
xbar 는 라이트/다크 두 가지 색 지정(`color=라이트,다크`)을 지원하지 않을 수 있어 색이 단색으로 보일 수 있습니다.

## 문제 해결

- 메뉴바에 아무것도 안 뜨거나 `env: node: No such file or directory` 가 보이면, 앱이 셸의 PATH 를 못 읽은 것입니다.
  첫 줄을 `#!/opt/homebrew/bin/node` 처럼 `which node` 결과의 절대 경로로 바꾸세요.
- ⚠ 와 함께 오류 메시지가 보이면 드롭다운의 `/api/plain?lite=1` 링크를 열어 응답을 확인하세요.
