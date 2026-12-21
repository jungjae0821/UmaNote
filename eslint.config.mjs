// React hooks 규칙만 검사한다 (npm run lint). 빌드는 lint 결과로 멈추지 않는다(next.config.ts의 eslint.ignoreDuringBuilds)
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: [".next/**", "node_modules/**", "public/**", ".claude/**", "scripts/**", "next-env.d.ts"] },
  {
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
);
