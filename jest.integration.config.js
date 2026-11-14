const baseConfig = require("./jest.config");

module.exports = {
  ...baseConfig,
  testMatch: ["**/*.integration.test.ts"],
  testPathIgnorePatterns: ["/node_modules/", "/.claude/"],
  testEnvironment: "<rootDir>/test/integration/environment.js",
  setupFilesAfterEnv: ["<rootDir>/test/integration/setup.ts"],
  forceExit: true,
};
