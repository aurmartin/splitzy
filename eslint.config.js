/* global __dirname */
const { defineConfig } = require("eslint/config");

const expoConfig = require("eslint-config-expo/flat");
const eslintPluginPrettierRecommended = require("eslint-plugin-prettier/recommended");

module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,
  {
    rules: {
      // `tsc` already rejects real redeclarations, and this rule flags a type and a value sharing a name (e.g. `Money`).
      "@typescript-eslint/no-redeclare": "off",
      // Flags calls on i18next's default export, which is its instance.
      "import/no-named-as-default-member": "off",
      // The preset spreads react-hooks' `recommended`; this is the only rule `recommended-latest` adds.
      "react-hooks/void-use-memo": "error",
    },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: __dirname },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      // Async JSX event handlers (`onPress`, `onSubmit`…) are idiomatic in React and catch their own errors.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/consistent-type-imports": ["error", { disallowTypeAnnotations: false }],
      "import/consistent-type-specifier-style": ["error", "prefer-top-level"],
    },
  },
  {
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["../*"], message: "Import from `@/` instead." }] }],
    },
  },
  {
    ignores: ["app/**", "app.config.ts"],
    rules: {
      "import/no-default-export": "error",
    },
  },
  {
    // Integration tests read the Supabase service role key, which must stay out of `Env`: its client
    // variables are copied into the app config's `extra` and so shipped in the app.
    ignores: ["env.js", "lib/env.js", "test/integration/**"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Use `Env` from `@/lib/env`, which is validated." },
      ],
    },
  },
  {
    ignores: [
      "**/node_modules",
      ".claude/**/*",
      "**/.expo",
      "dist/**/*",
      "android/**/*",
      "ios/**/*",
      "server/**/*",
      "coverage/**/*",
    ],
  },
]);
