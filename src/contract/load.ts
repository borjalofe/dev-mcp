import type { EndpointDocument } from "./document.js";
import { validateStructure } from "./schema.js";
import { validateSemantics } from "./semantics.js";
import type { Violation } from "./violation.js";

export type LoadResult =
  | { readonly ok: true; readonly document: EndpointDocument }
  | { readonly ok: false; readonly violations: readonly Violation[] };

/**
 * Turn endpoint document text into a document the generator can trust.
 *
 * The structural gate runs first and, when it fails, the semantic checks do not
 * run: a document with a broken shape would produce semantic noise on top of the
 * real problem. Nothing here reads a file or writes one; that stays the caller's
 * decision.
 */
export function loadEndpointDocument(text: string): LoadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, violations: [{ pointer: "", message: `document is not valid JSON: ${reason(error)}` }] };
  }

  const structural = validateStructure(parsed);
  if (structural.length > 0) {
    return { ok: false, violations: structural };
  }

  const document = parsed as EndpointDocument;
  const semantic = validateSemantics(document);
  if (semantic.length > 0) {
    return { ok: false, violations: semantic };
  }

  return { ok: true, document };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
