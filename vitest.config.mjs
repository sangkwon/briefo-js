import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary", "json"],
      include: ["lib/**/*.js", "app/**/*.js"],
      // JSX가 든 React 컴포넌트·페이지는 node 단위 테스트 대상이 아니고, .js 확장자라 커버리지 파서가 읽지 못한다
      exclude: ["app/**/page.js", "app/**/layout.js", "app/components/**", "app/login/login-form.js"],
      reportOnFailure: true,
      // 회귀 방지용 최소치: 도입 시점 측정치(문장 43.28, 분기 42.88, 함수 37.66, 줄 46.14)보다 약 3%p 낮게.
      // PR 코멘트 액션이 이 파일을 문자열로 읽어 임계값을 표시하므로 숫자로 직접 적는다.
      thresholds: {
        statements: 40,
        branches: 40,
        functions: 35,
        lines: 43,
      },
    },
  },
});
