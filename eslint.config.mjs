import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

// Bugs only, no style rules: what tsc can't see, such as a promise nobody waits for or a hook's missing dependency.
export default defineConfig(
  globalIgnores(["**/dist/", "client/rsbuild.config.ts", "**/node_modules/", ".claude/", ".superpowers/", "client/public/", "client/scripts/"]),
  {
    files: ["{api,client,server,shared}/**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommended],
    languageOptions: { parserOptions: { project: ["tsconfig.json", "client/tsconfig.json", "server/tsconfig.test.json", "shared/tsconfig.test.json"], tsconfigRootDir: import.meta.dirname } },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      // tsc's noUnusedLocals and noUnusedParameters already cover this.
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    files: ["client/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
);
