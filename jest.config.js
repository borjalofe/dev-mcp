const tsTransform = ["ts-jest", { useESM: true, tsconfig: "tsconfig.json" }];

const project = (displayName, testMatch) => ({
  displayName,
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],
  transform: { "^.+\\.ts$": tsTransform },
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  testMatch,
});

export default {
  projects: [
    project("unit", ["<rootDir>/test/unit/**/*.test.ts"]),
    project("e2e", ["<rootDir>/test/e2e/**/*.test.ts"]),
  ],
};
