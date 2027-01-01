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
      // tsc's noUnusedLocals and noUnusedParameters, on in every package, cover this.
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    files: ["client/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      // tsc thinks a scroll returns nothing. In newer Chrome it is a promise, which React calls as the effect's clean-up, and the page crashes.
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name=/^use(Layout|Insertion)?Effect$/] > ArrowFunctionExpression[expression=true] CallExpression[callee.property.name=/^scroll(To|By|IntoView)?$/]",
          message: "Put the effect in braces: it must not return what a scroll returns.",
        },
      ],
    },
  },
);
