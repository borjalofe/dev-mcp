/**
 * Where one endpoint document lands in a project, and what its module needs.
 *
 * The plan is data: a list of template files and destinations, plus the edits the
 * generated module and the project module receive. Keeping it out of the writer
 * lets a test assert the file list without touching a filesystem, and lets the
 * writer commit to that list before it writes the first byte.
 */

import { fileURLToPath } from "node:url";

import type { RegionEdit } from "../module/markers.js";

import type { EmitErrorClassView, EmitView } from "./view.js";

/** The template that becomes the endpoint's own module file. */
export const ENDPOINT_MODULE_TEMPLATE = "shared/module.ts.hbs";

/** The three project files an endpoint edits, named once. */
export const PROJECT_MODULE = "src/app.module.ts";
export const ERROR_STATUS_FILE = "src/common/errors/error-status.ts";

/** Resolved from this module, so a published package reads its own templates. */
export const ENDPOINT_TEMPLATES_ROOT = fileURLToPath(
  new URL("../../templates/endpoint/", import.meta.url),
);

export type EndpointFile = {
  /** Template path, relative to {@link ENDPOINT_TEMPLATES_ROOT}. */
  readonly template: string;
  /** Destination path, relative to the project root. */
  readonly path: string;
};

/**
 * The files one endpoint adds to a project.
 *
 * The shared templates are emitted once per resource and come out identical for
 * every pattern, so a second endpoint on the same resource finds them unchanged.
 * The use case and the e2e test are what a pattern actually decides, so those two
 * live in a directory named after the pattern; the DTO and the controller are one
 * template each and read the pattern from the view.
 *
 * The module file is in the list like any other: it is rendered at the module
 * root once per endpoint and patched in memory before the first write, so a
 * project never sees a module file without its entries.
 */
export function planEndpointFiles(view: EmitView): EndpointFile[] {
  const base = `src/${view.moduleName}`;

  return [
    { template: "shared/entity.ts.hbs", path: `${base}/domain/${view.entityFile}.ts` },
    { template: "shared/port.ts.hbs", path: `${base}/ports/${view.portFile}.ts` },
    { template: "shared/adapter.ts.hbs", path: `${base}/adapters/${view.adapterFile}.ts` },
    { template: "shared/errors.ts.hbs", path: `${base}/${view.errorsFile}.ts` },
    { template: `${view.pattern}/use-case.ts.hbs`, path: `${base}/use-cases/${view.useCaseFile}.ts` },
    { template: "dto.ts.hbs", path: `${base}/dto/${view.dtoFile}.ts` },
    { template: "controller.ts.hbs", path: `${base}/${view.controllerFile}.ts` },
    { template: ENDPOINT_MODULE_TEMPLATE, path: `${base}/${view.moduleName}.module.ts` },
    { template: `${view.pattern}/e2e.ts.hbs`, path: `test/${view.operationFile}.e2e-spec.ts` },
  ];
}

/**
 * The edits the endpoint's own module file needs.
 *
 * Each edit carries one line on purpose. The insertion is idempotent by
 * contiguous block, and a second endpoint on the same resource legitimately
 * repeats the repository import and its provider entry: a multi-line block would
 * not match what is already there and would insert the same import twice, which
 * TypeScript rejects as a duplicate identifier. One line at a time is deduped
 * line at a time.
 */
export function moduleEdits(view: EmitView): RegionEdit[] {
  return [
    ...view.moduleImportLines.map((line) => ({ region: "module-imports" as const, lines: [line] })),
    ...view.moduleControllerLines.map((line) => ({ region: "controllers" as const, lines: [line] })),
    ...view.moduleProviderLines.map((line) => ({ region: "providers" as const, lines: [line] })),
  ];
}

/**
 * The edits the project's code-to-status map needs.
 *
 * One error class per code still has to answer with its status, and the map in
 * `src/common/errors/error-status.ts` is where a code becomes one. The entries go
 * between their own markers, so an endpoint adds the codes it introduces and
 * never touches the framework-level ones.
 */
export function errorStatusEdits(classes: readonly EmitErrorClassView[]): RegionEdit[] {
  return classes.map((errorClass) => ({
    region: "error-status" as const,
    // No leading indent: the insertion adds the marker's own, which is the
    // indentation of the object literal the entries land in.
    lines: [`${errorClass.code}: ${errorClass.status},`],
  }));
}

/**
 * The status entries this project is still missing.
 *
 * `VALIDATION_FAILED` already answers 400 in every generated project, and a second
 * copy of a key in one object literal does not compile. A code the map already
 * holds needs no entry, so it gets none.
 */
export function pendingStatusEdits(
  errorStatusText: string,
  classes: readonly EmitErrorClassView[],
): RegionEdit[] {
  const registered = new Set<string>();
  const body = /const STATUS_BY_CODE[^{]*\{([\s\S]*?)\n\}/.exec(errorStatusText)?.[1] ?? "";
  for (const match of body.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*:/gm)) {
    registered.add(match[1] ?? "");
  }

  return errorStatusEdits(classes.filter((errorClass) => !registered.has(errorClass.code)));
}

/**
 * The edits the project module needs to serve the route.
 *
 * Both regions or neither: an import without its `imports` entry compiles and
 * never serves the endpoint.
 */
export function projectModuleEdits(view: EmitView): RegionEdit[] {
  return [
    { region: "module-imports", lines: [view.appModuleImportLine] },
    { region: "module-registrations", lines: [view.appModuleRegistrationLine] },
  ];
}
