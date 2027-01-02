import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 커버리지 HTML 리포트 (npm run test:coverage)
    "coverage/**",
    // 안드로이드 위젯 앱 (Kotlin)
    "android/**",
  ]),
]);

export default eslintConfig;
