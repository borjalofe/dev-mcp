/**
 * The document shape the loader hands to the caller.
 *
 * These types mirror `v1-endpoint.schema.json` for the parts the generator reads
 * today. The schema stays the authority: the loader casts to these types only after
 * the structural gate has accepted the document, and a test keeps the shipped
 * schema identical to the published proposal.
 */

export type ValueType = "boolean" | "date" | "email" | "number" | "string" | "uuid";

export type HttpMethod = "GET" | "POST" | "PATCH";

export type EndpointPattern =
  | "individual-query"
  | "collection-query"
  | "resource-create"
  | "field-update";

export interface ResourceField {
  readonly name: string;
  readonly type: ValueType;
  readonly required?: boolean;
  readonly nullable?: boolean;
  readonly unique?: boolean;
  readonly readonly?: boolean;
  readonly generated?: boolean;
}

export interface Resource {
  readonly name: string;
  readonly pluralName: string;
  readonly identifier: string;
  readonly fields: readonly ResourceField[];
}

export interface UseCaseInput {
  readonly name: string;
  readonly type: ValueType;
  readonly required?: boolean;
  readonly nullable?: boolean;
}

export interface OutputField {
  readonly name: string;
  readonly type: ValueType;
}

export type UseCaseOutput =
  | { readonly kind: "fields"; readonly fields: readonly OutputField[] }
  | { readonly kind: "resource"; readonly cardinality: "one" | "many" }
  | { readonly kind: "none" };

export interface DomainError {
  readonly code: string;
  readonly status: number;
}

export interface UseCase {
  readonly name: string;
  readonly pattern: EndpointPattern;
  readonly input: readonly UseCaseInput[];
  readonly output: UseCaseOutput;
  readonly errors: readonly DomainError[];
}

export type BindingSource = "path" | "body" | "query";

export interface RequestBinding {
  readonly source: BindingSource;
  readonly name: string;
  readonly target: string;
}

export type ResponseBody = "resource" | "collection" | "none";

export interface EndpointResponse {
  readonly status: number;
  readonly body: ResponseBody;
  readonly error?: string;
}

export interface Endpoint {
  readonly operationId: string;
  readonly module: string;
  readonly method: HttpMethod;
  readonly path: string;
  readonly resource: Resource;
  readonly useCase: UseCase;
  readonly request: readonly RequestBinding[];
  readonly responses: readonly EndpointResponse[];
}

export interface ProjectApi {
  readonly versionHeader: string;
  readonly supportedVersions: readonly string[];
  readonly representation: "rest";
  readonly missingVersionStatus: number;
}

export interface Project {
  readonly name: string;
  readonly packageName: string;
  readonly api: ProjectApi;
}

export interface Criterion {
  readonly id: string;
  readonly statement: string;
  readonly testLevels: readonly string[];
  readonly examples: readonly { readonly given: unknown; readonly when: unknown; readonly then: unknown }[];
}

export interface Story {
  readonly id: string;
  readonly title: string;
  readonly acceptanceCriteria: readonly Criterion[];
}

export interface EndpointDocument {
  readonly schemaVersion: "0.1.0";
  readonly kind: "endpoint";
  readonly project: Project;
  readonly endpoint: Endpoint;
  readonly stories: readonly Story[];
}
