import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject } from "ajv";

import schemaJson from "./v1-endpoint.schema.json" with { type: "json" };
import type { Violation } from "./violation.js";

/** The draft the shipped schema declares and the validator implements. */
export const ENDPOINT_SCHEMA_DRAFT = "https://json-schema.org/draft/2020-12/schema";

/** The schema as published, for callers that need to inspect it. */
export const schemaDocument: unknown = schemaJson;

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validateDocument = ajv.compile(schemaJson);

/**
 * Check a document against the shipped schema.
 *
 * Returns every structural violation at once so a caller can fix a document in one
 * pass instead of one property per run.
 */
export function validateStructure(document: unknown): Violation[] {
  if (validateDocument(document)) {
    return [];
  }
  return (validateDocument.errors ?? []).map(toViolation);
}

function toViolation(error: ErrorObject): Violation {
  return { pointer: error.instancePath, message: describe(error) };
}

function describe(error: ErrorObject): string {
  const message = error.message ?? "is not valid";
  const params = error.params as { allowedValues?: readonly unknown[]; allowedValue?: unknown };
  if (params.allowedValues !== undefined && params.allowedValues.length > 0) {
    return `${message}: ${params.allowedValues.join(", ")}`;
  }
  if (params.allowedValue !== undefined) {
    return `${message}: ${String(params.allowedValue)}`;
  }
  return message;
}
