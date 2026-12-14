import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // External skill scripts — not project code
    ".opencode/**",
    // Vendored runtime (Cilla/phonon) is not our source code.
    "public/vendor/**",
    "public/model/**",
  ]),
  {
    rules: {
      // Legacy debt: keep these visible as warnings so CI is not blocked by
      // the existing 90+ `any` usages. New code should still avoid them.
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
]);

export default eslintConfig;
