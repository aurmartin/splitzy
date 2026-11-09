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
    },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/no-explicit-any": "warn",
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
