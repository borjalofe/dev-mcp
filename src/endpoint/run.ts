/**
 * Writes one endpoint document into an existing generated project.
 *
 * The order is: refuse, render, compare, write. Nothing touches the project until
 * every refusal is behind us and every file the run would create has been
 * rendered and checked, so a document that cannot be emitted leaves the project
 * byte for byte as it was.
 *
 * That first half is `prepareEndpoint`, and it is the whole answer to "what would
 * this document do". A real run applies it; `--print` reports it and stops, which
 * is why the two cannot disagree: there is one decision and two consumers.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import Handlebars from "handlebars";

import type { EndpointDocument } from "../contract/document.js";
import {
  applyRegionEdits,
  insertBetweenAllMarkers,
  isGenerated,
  markerEnd,
  markerStart,
  type MarkerRegion,
  type RegionEdit,
} from "../module/markers.js";
import { patchModuleRegions } from "../module/patch.js";

import {
  ENDPOINT_MODULE_TEMPLATE,
  ENDPOINT_TEMPLATES_ROOT,
  ERROR_STATUS_FILE,
  moduleEdits,
  pendingStatusEdits,
  planEndpointFiles,
  PROJECT_MODULE,
  projectModuleEdits,
  type EndpointFile,
} from "./plan.js";
import { buildView, type EmitRefusal as ViewRefusal, type EmitView } from "./view.js";

/** Why the generator refused to emit this document into this project. */
export type EmitRefusal =
  | ViewRefusal
  | "file-conflict"
  | "markers-missing"
  | "module-not-found"
  | "not-a-project"
  | "not-generated"
  | "template-failed"
  | "unsupported-version"
  | "version-header-mismatch";

export type EmitResult =
  | {
      ok: true;
      /** Files this run created. */
      written: string[];
      /** Project files whose content already matched. */
      unchanged: string[];
      /** Project files this run inserted entries into. */
      patched: string[];
    }
  | { ok: false; refusal: EmitRefusal; message: string };

/** One file the run creates, with the bytes it writes. */
export type PlannedWrite = {
  readonly path: string;
  readonly text: string;
};

/**
 * One project file the run edits, with the entries it still needs.
 *
 * `edits` is what the writer applies; `inserted` is the subset the file does not
 * already hold, which is what a report can honestly call a change.
 */
export type PlannedPatch = {
  readonly path: string;
  readonly edits: readonly RegionEdit[];
  readonly inserted: readonly RegionEdit[];
  /** What the file held before the patch, when a failed run has to put it back. */
  readonly original?: string;
};

/** Everything a run would do, decided and rendered in memory. */
export type EndpointPlan = {
  readonly operationId: string;
  readonly dir: string;
  readonly writes: readonly PlannedWrite[];
  readonly patches: readonly PlannedPatch[];
  readonly unchanged: readonly string[];
};

export type PrepareResult =
  | { ok: true; plan: EndpointPlan }
  | { ok: false; refusal: EmitRefusal; message: string };

const ERROR_STATUS = ERROR_STATUS_FILE;
const MODULE_TEMPLATE = ENDPOINT_MODULE_TEMPLATE;
const VERSION_CONSTANTS = "src/version/version.constants.ts";

/**
 * Decides what emitting `document` into `options.dir` would do, without doing it.
 *
 * Every refusal a real run makes is made here, because the refusals are about the
 * project, not about the writing: a directory that is not a generated project, a
 * module this tool did not write, a file another endpoint owns, a version the
 * project does not serve. A dry run that skipped them would promise writes the
 * run then refuses.
 */
export async function prepareEndpoint(
  document: EndpointDocument,
  options: { dir: string },
): Promise<PrepareResult> {
  const project = resolve(options.dir);

  const built = buildView(document);
  if (!built.ok) {
    return { ok: false, refusal: built.refusal, message: built.message };
  }
  const view = built.view;

  const planned = planEndpointFiles(view);
  const moduleFile = planned.find((file) => file.template === MODULE_TEMPLATE);
  if (moduleFile === undefined) {
    return {
      ok: false,
      refusal: "template-failed",
      message: `the file plan has no ${MODULE_TEMPLATE}, so the endpoint would serve nothing`,
    };
  }

  const existingModule = await readOptional(join(project, moduleFile.path));
  const checked = await checkProject(project, view, moduleFile.path, existingModule);
  if (!checked.ok) {
    return checked;
  }

  const errorStatusText = await readOptional(join(project, ERROR_STATUS));
  if (errorStatusText === undefined) {
    return {
      ok: false,
      refusal: "not-a-project",
      message: `${project} has no ${ERROR_STATUS}; this is not a project dev-mcp generated`,
    };
  }
  const statusEdits = pendingStatusEdits(errorStatusText, view.errorClasses);
  if (statusEdits.length > 0) {
    const statusProbe = insertBetweenAllMarkers(errorStatusText, statusEdits);
    if (!statusProbe.ok) {
      return markersMissing(ERROR_STATUS, statusProbe.region, statusProbe.missing);
    }
  }

  let rendered: Map<string, string>;
  try {
    rendered = await render(view, planned);
  } catch (error) {
    return {
      ok: false,
      refusal: "template-failed",
      message: `could not render the endpoint template set: ${messageOf(error)}`,
    };
  }

  const writes: PlannedWrite[] = [];
  const unchanged: string[] = [];
  for (const file of planned) {
    const text = rendered.get(file.path);
    if (text === undefined) {
      return {
        ok: false,
        refusal: "template-failed",
        message: `the template ${file.template} produced no ${file.path}`,
      };
    }

    const existing = await readOptional(join(project, file.path));
    if (existing === undefined) {
      writes.push({ path: file.path, text });
      continue;
    }

    if (!isGenerated(existing)) {
      return notOurs(file.path);
    }
    if (file === moduleFile) {
      // Grown through its markers below, never replaced: it already holds the
      // entries of every endpoint on this resource.
      continue;
    }
    if (existing === text) {
      unchanged.push(file.path);
      continue;
    }
    return {
      ok: false,
      refusal: "file-conflict",
      message: `refusing to write ${file.path}: a different endpoint already generated it. Remove it, or emit the document that owns it`,
    };
  }

  const patches: PlannedPatch[] = [];

  if (existingModule !== undefined) {
    const plannedPatch = planPatch(moduleFile.path, existingModule, moduleEdits(view), true);
    if (!plannedPatch.ok) {
      return plannedPatch;
    }
    if (plannedPatch.patch !== undefined) {
      patches.push(plannedPatch.patch);
    } else {
      unchanged.push(moduleFile.path);
    }
  }

  if (statusEdits.length > 0) {
    const plannedPatch = planPatch(ERROR_STATUS, errorStatusText, statusEdits, true);
    if (!plannedPatch.ok) {
      return plannedPatch;
    }
    if (plannedPatch.patch !== undefined) {
      patches.push(plannedPatch.patch);
    } else {
      unchanged.push(ERROR_STATUS);
    }
  }

  const plannedPatch = planPatch(PROJECT_MODULE, checked.projectModule, projectModuleEdits(view), false);
  if (!plannedPatch.ok) {
    return plannedPatch;
  }
  if (plannedPatch.patch !== undefined) {
    patches.push(plannedPatch.patch);
  } else {
    unchanged.push(PROJECT_MODULE);
  }

  return {
    ok: true,
    plan: {
      operationId: view.operation,
      dir: project,
      writes: writes.sort((left, right) => left.path.localeCompare(right.path)),
      patches,
      unchanged: unchanged.sort(),
    },
  };
}

/**
 * Emits the endpoint into the project at `options.dir`.
 *
 * A file that belongs to the resource rather than to the operation (the module,
 * the entity, the port, the adapter, the errors) is patched through its markers
 * when it already exists, so a second endpoint on the same resource adds its
 * entries instead of owning the file. The project module is patched last: an
 * entry that exists without its file would break the build.
 */
export async function runAddEndpoint(
  document: EndpointDocument,
  options: { dir: string },
): Promise<EmitResult> {
  const prepared = await prepareEndpoint(document, options);
  if (!prepared.ok) {
    return prepared;
  }

  return applyEndpointPlan(prepared.plan);
}

/** Carries out a plan, undoing the files it created when a patch fails. */
export async function applyEndpointPlan(plan: EndpointPlan): Promise<EmitResult> {
  const created: string[] = [];
  try {
    for (const write of plan.writes) {
      const target = join(plan.dir, write.path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, write.text, "utf8");
      created.push(write.path);
    }
  } catch (error) {
    for (const path of created) {
      await rm(join(plan.dir, path), { force: true });
    }
    return {
      ok: false,
      refusal: "template-failed",
      message: `could not write the endpoint files, nothing was kept: ${messageOf(error)}`,
    };
  }

  const patched: string[] = [];
  const unchanged = [...plan.unchanged];
  const restorable: { path: string; text: string }[] = [];

  for (const patch of plan.patches) {
    const applied = await patchModuleRegions({ path: join(plan.dir, patch.path), edits: patch.edits });
    if (!applied.ok) {
      for (const path of created) {
        await rm(join(plan.dir, path), { force: true });
      }
      for (const file of restorable) {
        await writeFile(join(plan.dir, file.path), file.text, "utf8");
      }
      return { ok: false, refusal: applied.refusal, message: applied.message };
    }
    if (applied.changed) {
      patched.push(patch.path);
      if (patch.original !== undefined) {
        restorable.push({ path: patch.path, text: patch.original });
      }
    } else {
      unchanged.push(patch.path);
    }
  }

  return { ok: true, written: created.sort(), unchanged: unchanged.sort(), patched };
}

type PlannablePatch =
  | { ok: true; patch?: PlannedPatch }
  | { ok: false; refusal: EmitRefusal; message: string };

/**
 * The patch a file needs, or none when it already holds every entry.
 *
 * The insertion is the writer's own: the same call decides whether there is
 * anything to do and which lines it is. A dry run therefore reports the pending
 * lines, never the ones the caller named.
 */
function planPatch(
  path: string,
  original: string,
  edits: readonly RegionEdit[],
  restorable: boolean,
): PlannablePatch {
  const applied = applyRegionEdits(original, edits);
  if (!applied.ok) {
    return markersMissing(path, applied.region, applied.missing);
  }
  if (!applied.changed) {
    return { ok: true };
  }

  return {
    ok: true,
    patch: { path, edits, inserted: applied.inserted, ...(restorable ? { original } : {}) },
  };
}

/**
 * Renders every planned file into memory.
 *
 * The templates come through Handlebars without escaping: the output is
 * TypeScript and JSON, not HTML, so `"` must stay `"`. Rendering in memory means
 * a template that fails throws before the project is touched, and there is no
 * staging directory to clean up.
 */
async function render(
  view: EmitView,
  planned: readonly EndpointFile[],
): Promise<Map<string, string>> {
  const handlebars = Handlebars.create();
  const rendered = new Map<string, string>();

  for (const file of planned) {
    const source = await readFile(join(ENDPOINT_TEMPLATES_ROOT, file.template), "utf8");
    const template = handlebars.compile(source, { noEscape: true });
    rendered.set(file.path, template({ ...view }));
  }

  // The module template is rendered empty and filled in memory, so a first write
  // never lands a module without the entries it needs to serve anything.
  const moduleFile = planned.find((file) => file.template === MODULE_TEMPLATE);
  if (moduleFile !== undefined) {
    const filled = insertBetweenAllMarkers(rendered.get(moduleFile.path) ?? "", moduleEdits(view));
    if (!filled.ok) {
      throw new Error(`the module template lost its ${filled.region} markers`);
    }
    rendered.set(moduleFile.path, filled.text);
  }

  return rendered;
}

type ProjectCheck =
  | { ok: true; projectModule: string }
  | { ok: false; refusal: EmitRefusal; message: string };

/** Reads the project's own rules: it must be a project this generator wrote. */
async function checkProject(
  project: string,
  view: EmitView,
  modulePath: string,
  existingModule: string | undefined,
): Promise<ProjectCheck> {
  if ((await readOptional(join(project, "package.json"))) === undefined) {
    return {
      ok: false,
      refusal: "not-a-project",
      message: `${project} has no package.json; run \`dev-mcp init\` first or point --dir at the project root`,
    };
  }

  const projectModule = await readOptional(join(project, PROJECT_MODULE));
  if (projectModule === undefined) {
    return {
      ok: false,
      refusal: "not-a-project",
      message: `${project} has no ${PROJECT_MODULE}; this is not a project dev-mcp generated`,
    };
  }
  if (!isGenerated(projectModule)) {
    return notOurs(PROJECT_MODULE, "not-generated");
  }
  const projectProbe = insertBetweenAllMarkers(projectModule, projectModuleEdits(view));
  if (!projectProbe.ok) {
    return markersMissing(PROJECT_MODULE, projectProbe.region, projectProbe.missing);
  }

  if (existingModule !== undefined) {
    if (!isGenerated(existingModule)) {
      return notOurs(modulePath, "not-generated");
    }
    const moduleProbe = insertBetweenAllMarkers(existingModule, moduleEdits(view));
    if (!moduleProbe.ok) {
      return markersMissing(modulePath, moduleProbe.region, moduleProbe.missing);
    }
  }

  const constants = await readOptional(join(project, VERSION_CONSTANTS));
  if (constants === undefined) {
    return {
      ok: false,
      refusal: "not-a-project",
      message: `${project} has no ${VERSION_CONSTANTS}; this is not a project dev-mcp generated`,
    };
  }

  const header = /API_VERSION_HEADER\s*=\s*"([^"]*)"/.exec(constants)?.[1];
  if (header !== view.versionHeader) {
    return {
      ok: false,
      refusal: "version-header-mismatch",
      message: `the document declares the ${view.versionHeader} header and the project requires ${header ?? "a header this generator cannot read"}; one of the two is wrong`,
    };
  }

  const versions = [...constants.matchAll(/SUPPORTED_API_VERSIONS[^=]*=\s*\[([^\]]*)\]/g)].flatMap((match) =>
    [...(match[1] ?? "").matchAll(/"([^"]*)"/g)].map((found) => found[1] ?? ""),
  );
  if (versions.length > 0 && !versions.includes(view.supportedVersion)) {
    return {
      ok: false,
      refusal: "unsupported-version",
      message: `the document documents version ${view.supportedVersion} and the project serves ${versions.join(", ")}`,
    };
  }

  return { ok: true, projectModule };
}

function notOurs(
  path: string,
  refusal: Extract<EmitRefusal, "file-conflict" | "not-generated"> = "file-conflict",
): Extract<PrepareResult, { ok: false }> {
  return {
    ok: false,
    refusal,
    message: `refusing to write ${path}: the file exists and does not carry the dev-mcp generated header, so this tool did not write it`,
  };
}

function markersMissing(
  path: string,
  region: MarkerRegion,
  missing: readonly string[],
): Extract<PrepareResult, { ok: false }> {
  return {
    ok: false,
    refusal: "markers-missing",
    message: `refusing to edit ${path}: expected ${markerStart(region)} and ${markerEnd(region)} around the ${region} list, found ${missing.join(" and ")} missing`,
  };
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

// Structural checks, not `instanceof`: Jest runs each file in its own VM context.
function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function messageOf(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      return message;
    }
  }
  return String(error);
}
