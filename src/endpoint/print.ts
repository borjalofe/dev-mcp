/**
 * What `add endpoint --print` says: the plan, in the words the run reports.
 *
 * The lines reuse the three verbs of a real run (`written`, `patched`,
 * `unchanged`), so a reader can put both outputs side by side and see that the
 * plan named exactly the files the run then touched. A dry run that invented its
 * own vocabulary would need a translation step, and a translation step is where
 * a promise stops matching what happens.
 */

import type { EndpointDocument } from "../contract/document.js";
import { prepareEndpoint, type EmitRefusal, type EndpointPlan } from "./run.js";

export type PrintResult =
  | { ok: true; lines: string[] }
  | { ok: false; refusal: EmitRefusal; message: string };

/** Resolves the plan for `document` and renders it, without touching the project. */
export async function printEndpointPlan(
  document: EndpointDocument,
  options: { dir: string },
): Promise<PrintResult> {
  const prepared = await prepareEndpoint(document, options);
  if (!prepared.ok) {
    return prepared;
  }

  return { ok: true, lines: formatEndpointPlan(prepared.plan) };
}

/** The report itself: one line per file, plus the lines each patch inserts. */
export function formatEndpointPlan(plan: EndpointPlan): string[] {
  const lines = [
    `${plan.operationId}: ${count(plan.writes.length, "file")} to write, ` +
      `${count(plan.patches.length, "patch", "patches")}, ` +
      `${count(plan.unchanged.length, "file")} unchanged in ${plan.dir}`,
  ];

  for (const write of plan.writes) {
    lines.push(`  written ${write.path}`);
  }

  for (const patch of plan.patches) {
    lines.push(`  patched ${patch.path}`);
    for (const edit of patch.inserted) {
      for (const line of edit.lines) {
        lines.push(`    + ${line.trim()}`);
      }
    }
  }

  for (const path of plan.unchanged) {
    lines.push(`  unchanged ${path}`);
  }

  lines.push("--print wrote nothing.");
  return lines;
}

function count(value: number, singular: string, plural = `${singular}s`): string {
  return `${value} ${value === 1 ? singular : plural}`;
}
