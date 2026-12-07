import { fileURLToPath } from "node:url";

/**
 * The template set `init` emits, in the order the files are listed to a human.
 *
 * Each entry is both the destination path inside the generated project and the
 * template file name with a `.hbs` suffix under `templates/init/`. The golden test
 * pins this list, so adding a file here without a template, or the reverse, fails.
 */
export const EMITTED_PATHS: readonly string[] = [
  "package.json",
  "tsconfig.json",
  "tsconfig.build.json",
  "jest.config.js",
  "README.md",
  "src/main.ts",
  "src/app.module.ts",
  "src/version/version.constants.ts",
  "src/version/version-exempt.decorator.ts",
  "src/version/version.guard.ts",
  "src/health/health.controller.ts",
  "src/health/health.module.ts",
  "src/common/errors/domain-error.ts",
  "src/common/errors/error-body.ts",
  "src/common/errors/error-status.ts",
  "src/common/errors/domain-error.filter.ts",
  "src/common/http/container.ts",
  "src/common/http/pagination.ts",
  "test/smoke.e2e-spec.ts",
  "test/unit/version.guard.spec.ts",
  "test/unit/pagination.spec.ts",
];

/**
 * Where the templates live, resolved from this module rather than the working
 * directory, so the package works when it is run from any directory.
 */
export const TEMPLATES_ROOT = fileURLToPath(new URL("../../templates/init/", import.meta.url));
