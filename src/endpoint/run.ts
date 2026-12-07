/**
 * Writes one endpoint document into an existing generated project.
 *
 * The order is: refuse, render, compare, write. Nothing touches the project until
 * every refusal is behind us and every file the run would create has been
 * rendered and checked, so a document that cannot be emitted leaves the project
 * byte for byte as it was.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import Handlebars from "handlebars";

import type { EndpointDocument } from "../contract/document.js";
import {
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

const ERROR_STATUS = ERROR_STATUS_FILE;
const MODULE_TEMPLATE = ENDPOINT_MODULE_TEMPLATE;
const VERSION_CONSTANTS = "src/version/version.constants.ts";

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
  if (checked !== undefined) {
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

  const toWrite = new Map<string, string>();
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
      toWrite.set(file.path, text);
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

  const created: string[] = [];
  try {
    for (const [path, text] of toWrite) {
      const target = join(project, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, text, "utf8");
      created.push(path);
    }
  } catch (error) {
    for (const path of created) {
      await rm(join(project, path), { force: true });
    }
    return {
      ok: false,
      refusal: "template-failed",
      message: `could not write the endpoint files, nothing was kept: ${messageOf(error)}`,
    };
  }

  const patched: string[] = [];
  const originals = new Map<string, string>();
  const targets: { path: string; edits: RegionEdit[]; original: string }[] = [];
  if (existingModule !== undefined) {
    targets.push({ path: moduleFile.path, edits: moduleEdits(view), original: existingModule });
  }
  if (statusEdits.length > 0) {
    targets.push({ path: ERROR_STATUS, edits: statusEdits, original: errorStatusText });
  }
  targets.push({ path: PROJECT_MODULE, edits: projectModuleEdits(view), original: "" });

  for (const target of targets) {
    const patch = await patchModuleRegions({ path: join(project, target.path), edits: target.edits });
    if (!patch.ok) {
      for (const path of created) {
        await rm(join(project, path), { force: true });
      }
      for (const [path, original] of originals) {
        await writeFile(join(project, path), original, "utf8");
      }
      return { ok: false, refusal: patch.refusal, message: patch.message };
    }
    if (patch.changed) {
      patched.push(target.path);
      if (target.original !== "") {
        originals.set(target.path, target.original);
      }
    } else {
      unchanged.push(target.path);
    }
  }

  return { ok: true, written: created.sort(), unchanged: unchanged.sort(), patched };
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

/** Reads the project's own rules: it must be a project this generator wrote. */
async function checkProject(
  project: string,
  view: EmitView,
  modulePath: string,
  existingModule: string | undefined,
): Promise<Extract<EmitResult, { ok: false }> | undefined> {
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

  return undefined;
}

function notOurs(
  path: string,
  refusal: Extract<EmitRefusal, "file-conflict" | "not-generated"> = "file-conflict",
): Extract<EmitResult, { ok: false }> {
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
): Extract<EmitResult, { ok: false }> {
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
