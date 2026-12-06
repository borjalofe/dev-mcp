/**
 * Public entry point of `@borjalofe/dev-mcp`.
 *
 * What is exported here is the contract surface: the loader that turns document
 * text into a trusted document, the two gates it runs, and the types it hands out.
 * Emission, file writes and the MCP server arrive in later work units.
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
export { ENDPOINT_SCHEMA_DRAFT, schemaDocument, validateStructure } from "./contract/schema.js";
export { validateSemantics } from "./contract/semantics.js";
export type { Violation } from "./contract/violation.js";
export { formatViolation } from "./contract/violation.js";
