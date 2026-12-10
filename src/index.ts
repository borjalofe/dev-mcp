/**
 * Public entry point of `@borjalofe/dev-mcp`.
 *
 * What is exported here is the contract surface: the loader that turns document
 * text into a trusted document, the structural gate, and the types it hands out.
 *
 * The semantic gate is deliberately not exported. It assumes a document that already
 * passed the structural gate, so calling it with anything else is a programming
 * error the type system states; the loader is the only supported way in.
 *
 * Emission is exported as the two pieces it is made of: `runAddEndpoint` writes an
 * endpoint into a project, and the pure `buildView` plus `planEndpointFiles` answer
 * what it would write without touching a filesystem.
 *
 * The two operations a front end performs are exported as `initOperation` and
 * `addEndpointOperation`: they take the same values the CLI parses and return the
 * lines the CLI prints, so a program that wants them does not have to drive a
 * terminal. `createMcpServer` is the same pair as MCP tools, for a caller that
 * owns the transport.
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
export { patchModule, patchModuleRegions } from "./module/patch.js";
export type { RegionEdit } from "./module/markers.js";
export { insertBetweenAllMarkers } from "./module/markers.js";
export type { AddEndpointArgs, AddEndpointArgsResult } from "./endpoint/args.js";
export { parseAddEndpointArgs } from "./endpoint/args.js";
export type {
  AddEndpointOutcome,
  AddEndpointRequest,
  InitOutcome,
  InitRequest,
} from "./core/operations.js";
export { addEndpointOperation, initOperation } from "./core/operations.js";
export { createMcpServer } from "./mcp/server.js";
export type { EndpointFile } from "./endpoint/plan.js";
export { planEndpointFiles } from "./endpoint/plan.js";
export type { EmitRefusal, EmitResult } from "./endpoint/run.js";
export { runAddEndpoint } from "./endpoint/run.js";
export type { EmitView, EmitViewResult } from "./endpoint/view.js";
export { buildView } from "./endpoint/view.js";
