# Briefo 안드로이드 위젯

코스피·S&P500·나스닥 100과 내 관심종목을 홈 화면에 보여주는 위젯 앱입니다. Android 8.0 이상에서 동작합니다.

<img src="../docs/images/android-widget.png" alt="Briefo 안드로이드 위젯" width="320">

## 설치

JDK 21과 Android SDK(플랫폼 37)가 필요합니다. Android Studio에서 이 폴더를 열면 `local.properties`(SDK 위치)가 만들어집니다. 직접 빌드할 때는 `ANDROID_HOME`을 지정하세요.

```bash
./gradlew installDebug
```

휴대폰을 USB로 연결하고 USB 디버깅을 켜 둔 상태에서 실행합니다. 디버그 서명은 컴퓨터마다 달라서, 다른 컴퓨터에서 빌드한 앱으로 덮어쓰려면 먼저 지워야 합니다.

## 연결

1. Briefo 대시보드에 로그인하고 **연동 → 안드로이드 위젯 → 코드 만들기**를 누릅니다.
2. 앱에 코드 8자리를 입력합니다. 코드는 5분 동안 한 번만 쓸 수 있습니다.
3. **홈 화면에 위젯 추가**를 누릅니다.

기기마다 읽기 전용 토큰을 따로 받으므로 macOS 메뉴바 연결에는 영향이 없습니다. 앱을 지우기 전에 앱에서 **연결 해제**를 누르거나, 대시보드의 같은 창에서 해제하세요.

## 갱신

- 15분쯤마다 갱신합니다(WorkManager 최소 주기). 절전 상태에서는 더 늦어질 수 있습니다. 위젯의 시각이 마지막으로 받은 시세의 기준입니다.
- 새로고침 버튼을 누르면 바로 받습니다. 실패하면 이전 시세를 그대로 두고 "갱신 실패"를 표시합니다.

## 개발

```bash
./gradlew testDebugUnitTest lintDebug
adb reverse tcp:3000 tcp:3000
./gradlew installDebug -Pbriefo.baseUrl=http://localhost:3000   # 로컬 서버로 시험
```

표시할 값과 그래프 좌표는 서버(`lib/widget.js`)가 정하고 앱은 그대로 그립니다.
