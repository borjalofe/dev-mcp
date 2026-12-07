const tsTransform = ["ts-jest", { useESM: true, tsconfig: "tsconfig.json" }];

const project = (displayName, testMatch) => ({
  displayName,
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],
  transform: { "^.+\\.ts$": tsTransform },
  // The emitted JavaScript imports "./x.js" while the source is "./x.ts".
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  testMatch,
});

export default {
  projects: [
    project("unit", ["<rootDir>/test/unit/**/*.spec.ts"]),
    project("e2e", ["<rootDir>/test/**/*.e2e-spec.ts"]),
  ],
};
