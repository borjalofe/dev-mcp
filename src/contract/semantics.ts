import type {
  DomainError,
  Endpoint,
  EndpointPattern,
  EndpointResponse,
  HttpMethod,
  RequestBinding,
  Resource,
  Story,
  UseCaseInput,
} from "./document.js";
import type { Violation } from "./violation.js";

const IDENTITY_TYPES: readonly string[] = ["uuid", "string", "number"];

const REQUIRED_METHOD: Readonly<Record<EndpointPattern, HttpMethod>> = {
  "individual-query": "GET",
  "collection-query": "GET",
  "resource-create": "POST",
  "field-update": "PATCH",
};

/**
 * Check the rules the schema cannot express: agreement between parts of one
 * document. Every message names the one place that has to change.
 */
export function validateSemantics(document: {
  readonly endpoint: Endpoint;
  readonly stories: readonly Story[];
}): Violation[] {
  const violations: Violation[] = [];
  const { endpoint } = document;

  checkResource(endpoint.resource, violations);
  checkInputs(endpoint.useCase.input, violations);
  checkRequestBindings(endpoint, violations);
  checkResponses(endpoint.useCase.errors, endpoint.responses, violations);
  checkPattern(endpoint, violations);
  checkStories(document.stories, violations);

  return violations;
}

function at(...segments: readonly (string | number)[]): string {
  return segments
    .map((segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}

function report(violations: Violation[], pointer: string, message: string): void {
  violations.push({ pointer, message });
}

function checkResource(resource: Resource, violations: Violation[]): void {
  const seen = new Set<string>();
  resource.fields.forEach((field, index) => {
    if (seen.has(field.name)) {
      report(violations, at("endpoint", "resource", "fields", index, "name"), `duplicate resource field name "${field.name}"`);
      return;
    }
    seen.add(field.name);
  });

  const identifierField = resource.fields.find((field) => field.name === resource.identifier);
  if (identifierField === undefined) {
    report(violations, at("endpoint", "resource", "identifier"), `identifier "${resource.identifier}" is not a declared field`);
    return;
  }
  if (!IDENTITY_TYPES.includes(identifierField.type)) {
    report(violations, at("endpoint", "resource", "identifier"), `identifier type "${identifierField.type}" cannot be an identity`);
  }
}

function checkInputs(inputs: readonly UseCaseInput[], violations: Violation[]): void {
  const seen = new Set<string>();
  inputs.forEach((input, index) => {
    if (seen.has(input.name)) {
      report(violations, at("endpoint", "useCase", "input", index, "name"), `duplicate use case input name "${input.name}"`);
      return;
    }
    seen.add(input.name);
  });
}

function pathParameters(path: string): string[] {
  return path
    .split("/")
    .filter((segment) => segment.startsWith(":"))
    .map((segment) => segment.slice(1));
}

function checkRequestBindings(endpoint: Endpoint, violations: Violation[]): void {
  const parameters = pathParameters(endpoint.path);
  const pathBindings = endpoint.request.filter((binding) => binding.source === "path");
  const boundNames = new Set(pathBindings.map((binding) => binding.name));

  const unbound = parameters.filter((parameter) => !boundNames.has(parameter));
  if (unbound.length > 0) {
    report(violations, at("endpoint", "path"), `path parameters without a binding: ${unbound.join(", ")}`);
  }

  const inputNames = new Set(endpoint.useCase.input.map((input) => input.name));

  endpoint.request.forEach((binding: RequestBinding, index) => {
    if (binding.source === "path") {
      if (!parameters.includes(binding.name)) {
        report(violations, at("endpoint", "request", index, "name"), `path binding "${binding.name}" has no path parameter`);
      }
    } else if (!inputNames.has(binding.name)) {
      report(violations, at("endpoint", "request", index, "name"), `${binding.source} binding "${binding.name}" is not a use case input`);
    }

    if (!inputNames.has(binding.target) && binding.target !== endpoint.resource.identifier) {
      report(
        violations,
        at("endpoint", "request", index, "target"),
        `binding target "${binding.target}" is not declared in use case input or identifier`,
      );
    }
  });
}

function checkResponses(
  errors: readonly DomainError[],
  responses: readonly EndpointResponse[],
  violations: Violation[],
): void {
  const declaredStatus = new Map(errors.map((error) => [error.code, error.status]));

  responses.forEach((response, index) => {
    if (response.error === undefined) {
      if (response.status >= 400) {
        report(violations, at("endpoint", "responses", index), `error response ${response.status} does not name an error code`);
      }
      return;
    }

    const status = declaredStatus.get(response.error);
    if (status === undefined) {
      report(violations, at("endpoint", "responses", index, "error"), `response error "${response.error}" is not declared in use case errors`);
      return;
    }
    if (status !== response.status) {
      report(
        violations,
        at("endpoint", "responses", index, "status"),
        `response status ${response.status} disagrees with declared status ${status} for ${response.error}`,
      );
    }
  });
}

function bodyOf(responses: readonly EndpointResponse[], status: number): string | undefined {
  return responses.find((response) => response.status === status)?.body;
}

function checkPattern(endpoint: Endpoint, violations: Violation[]): void {
  const { pattern, output } = endpoint.useCase;
  const required = REQUIRED_METHOD[pattern];

  if (endpoint.method !== required) {
    report(violations, at("endpoint", "method"), `pattern ${pattern} requires ${required}`);
  }

  switch (pattern) {
    case "individual-query": {
      if (bodyOf(endpoint.responses, 200) !== "resource") {
        report(violations, at("endpoint", "responses"), `pattern ${pattern} requires a 200 response that carries the resource`);
      }
      return;
    }
    case "collection-query": {
      if (bodyOf(endpoint.responses, 200) !== "collection") {
        report(violations, at("endpoint", "responses"), `pattern ${pattern} requires a 200 response that carries the collection`);
      }
      if (output.kind !== "resource" || output.cardinality !== "many") {
        report(violations, at("endpoint", "useCase", "output"), `pattern ${pattern} requires an output of kind resource with cardinality many`);
      }
      return;
    }
    case "resource-create": {
      if (bodyOf(endpoint.responses, 201) !== "resource") {
        report(violations, at("endpoint", "responses"), `pattern ${pattern} requires a 201 response that carries the resource`);
      }
      if (output.kind !== "resource" || output.cardinality !== "one") {
        report(violations, at("endpoint", "useCase", "output"), `pattern ${pattern} requires an output of kind resource with cardinality one`);
      }
      return;
    }
    case "field-update": {
      const body = bodyOf(endpoint.responses, 200);
      if (body !== "resource" && body !== "none") {
        report(violations, at("endpoint", "responses"), `pattern ${pattern} requires a 200 response that carries the resource or nothing`);
      }
      return;
    }
  }
}

function checkStories(stories: readonly Story[], violations: Violation[]): void {
  const storyIds = new Set<string>();
  const criterionIds = new Set<string>();

  stories.forEach((story, storyIndex) => {
    if (storyIds.has(story.id)) {
      report(violations, at("stories", storyIndex, "id"), `duplicate story id "${story.id}"`);
    }
    storyIds.add(story.id);

    story.acceptanceCriteria.forEach((criterion, criterionIndex) => {
      const pointer = at("stories", storyIndex, "acceptanceCriteria", criterionIndex, "id");
      if (criterionIds.has(criterion.id)) {
        report(violations, pointer, `duplicate acceptance criterion ids: ${criterion.id}`);
        return;
      }
      criterionIds.add(criterion.id);
      if (storyIds.has(criterion.id)) {
        report(violations, pointer, `story id "${criterion.id}" is reused as a criterion id`);
      }
    });
  });
}
