/**
 * Public entry point of `@borjalofe/dev-mcp`.
 *
 * What is exported here is the contract surface: the loader that turns document
 * text into a trusted document, the structural gate, and the types it hands out.
 *
 * The semantic gate is deliberately not exported. It assumes a document that already
 * passed the structural gate, so calling it with anything else is a programming
 * error the type system states; the loader is the only supported way in. Emission,
 * the `init` generator that writes the project template set, and the MCP server
 * arrive in later work units.
 */

export type {
  BindingSource,
  Criterion,
  DomainError,
  Endpoint,
  EndpointDocument,
  EndpointPattern,
  EndpointResponse,
  HttpMethod,
  Project,
  ProjectApi,
  RequestBinding,
  Resource,
  ResourceField,
  ResponseBody,
  Story,
  UseCase,
  UseCaseInput,
  UseCaseOutput,
  ValueType,
} from "./contract/document.js";
export type { LoadResult } from "./contract/load.js";
export { loadEndpointDocument } from "./contract/load.js";
export type { InitArgs, InitArgsResult } from "./init/args.js";
export { DEFAULT_VERSION_HEADER, parseInitArgs } from "./init/args.js";
export type { InitAnswers, InitRefusal, InitResult } from "./init/run.js";
export { runInit } from "./init/run.js";
export { ENDPOINT_SCHEMA_DRAFT, schemaDocument, validateStructure } from "./contract/schema.js";
export type { Violation } from "./contract/violation.js";
export { formatViolation } from "./contract/violation.js";
export type { InsertResult, MarkerRegion } from "./module/markers.js";
export {
  GENERATED_HEADER,
  MARKER_REGIONS,
  insertBetweenMarkers,
  isGenerated,
  markerEnd,
  markerStart,
} from "./module/markers.js";
export type { PatchRefusal, PatchResult } from "./module/patch.js";
export { patchModule } from "./module/patch.js";
