/**
 * Turns one accepted endpoint document into the flat view the templates read.
 *
 * Every decision the templates need is made here, once. A template that had to
 * choose between two shapes would be a template that hides a rule, so the view
 * carries finished strings: names, field lines, provider lines, seed literals.
 *
 * The functions in this module are pure. They read the document and count; they
 * never touch the filesystem, so a refusal costs nothing and leaves no trace.
 */

import type {
  EndpointDocument,
  EndpointResponse,
  HttpMethod,
  ResourceField,
  UseCaseInput,
  ValueType,
} from "../contract/document.js";

/** Why the generator refused to emit this document. */
export type EmitRefusal =
  | "ambiguous-not-found-error"
  | "missing-not-found-error"
  | "path-identifier-mismatch"
  | "unbound-input"
  | "unsupported-binding"
  | "unsupported-identifier"
  | "unsupported-output"
  | "unsupported-pattern"
  | "unsupported-version";

export type EmitFieldView = {
  readonly name: string;
  readonly tsType: string;
  readonly optionalMark: string;
};

export type EmitZodFieldView = {
  readonly name: string;
  readonly schema: string;
};

export type EmitMappingView = {
  readonly name: string;
  readonly target: string;
};

export type EmitErrorClassView = {
  readonly className: string;
  readonly code: string;
  readonly message: string;
  readonly status: number;
};

export type EmitSeedFieldView = {
  readonly name: string;
  readonly value: string;
};

/**
 * Everything the individual-query templates interpolate.
 *
 * The type is deliberately flat and string-heavy: a template prints a value, it
 * does not compute one, and the tests can assert a generated file line by line
 * against a view they build by hand.
 */
export type EmitView = {
  readonly absentIdentifier: string;
  readonly adapterClass: string;
  readonly adapterFile: string;
  readonly appModuleImportLine: string;
  readonly appModuleRegistrationLine: string;
  readonly controllerClass: string;
  readonly controllerFile: string;
  readonly dtoFile: string;
  readonly entityFile: string;
  readonly errorClasses: readonly EmitErrorClassView[];
  readonly errorsFile: string;
  readonly fields: readonly EmitFieldView[];
  readonly identifier: string;
  readonly identifierClass: string;
  readonly inputFields: readonly EmitFieldView[];
  readonly inputType: string;
  readonly mappedFields: readonly EmitMappingView[];
  readonly method: HttpMethod;
  readonly methodDecorator: string;
  readonly methodLower: string;
  readonly moduleClass: string;
  readonly moduleControllerLines: readonly string[];
  readonly moduleImportLines: readonly string[];
  readonly moduleName: string;
  readonly moduleProviderLines: readonly string[];
  readonly nestImports: string;
  readonly notFoundClass: string;
  readonly notFoundCode: string;
  readonly notFoundStatus: number;
  readonly operation: string;
  readonly operationFile: string;
  readonly parseFunction: string;
  readonly pathTemplate: string;
  readonly pluralName: string;
  readonly portClass: string;
  readonly portFile: string;
  readonly portToken: string;
  readonly resourceClass: string;
  readonly resourceName: string;
  readonly responseDecorators: readonly string[];
  readonly returnType: string;
  readonly seedFields: readonly EmitSeedFieldView[];
  readonly summary: string;
  readonly supportedVersion: string;
  readonly swaggerImports: string;
  readonly useCaseClass: string;
  readonly useCaseFile: string;
  readonly validationErrorImport: string;
  readonly validationThrow: string;
  readonly versionHeader: string;
  readonly versionHeaderLower: string;
  readonly zodFields: readonly EmitZodFieldView[];
};

export type EmitViewResult =
  | { readonly ok: true; readonly view: EmitView }
  | { readonly message: string; readonly ok: false; readonly refusal: EmitRefusal };

const METHOD_DECORATOR: Record<HttpMethod, string> = {
  GET: "Get",
  PATCH: "Patch",
  POST: "Post",
};

const METHOD_LOWER: Record<HttpMethod, string> = {
  GET: "get",
  PATCH: "patch",
  POST: "post",
};

const SEED_UUID = "6f1b6b1e-9a1e-4b1e-8a1b-000000000001";
const ABSENT_UUID = "00000000-0000-4000-8000-000000000000";
const SEED_DATE = "2026-01-01T00:00:00.000Z";

const IDENTIFIER_TYPES: readonly ValueType[] = ["string", "uuid"];

/** The TypeScript type a document value maps to. */
export function tsTypeOf(type: ValueType): string {
  switch (type) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    default:
      return "string";
  }
}

/** The zod schema a request carrier maps to. Path and query carriers are strings. */
export function zodSchemaOf(type: ValueType): string {
  switch (type) {
    case "boolean":
      return 'z.enum(["true", "false"]).transform((value) => value === "true")';
    case "number":
      return "z.coerce.number()";
    case "uuid":
      return "z.uuid()";
    default:
      return "z.string()";
  }
}

/** A stable literal the e2e seeds and then expects back. */
export function seedValueOf(field: ResourceField): string {
  switch (field.type) {
    case "boolean":
      return "true";
    case "date":
      return `"${SEED_DATE}"`;
    case "email":
      return '"seed@example.test"';
    case "number":
      return "1";
    case "uuid":
      return `"${SEED_UUID}"`;
    default:
      return `"seed-${field.name}"`;
  }
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value[0]!.toUpperCase() + value.slice(1);
}

/** camelCase and PascalCase both become kebab-case: `getProduct` -> `get-product`. */
function kebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .toLowerCase();
}

/** A code becomes a sentence: `PRODUCT_NOT_FOUND` -> `product not found`. */
function messageOf(code: string): string {
  return code.toLowerCase().replaceAll("_", " ");
}

function fieldView(field: ResourceField): EmitFieldView {
  return {
    name: field.name,
    optionalMark: field.required === false ? "?" : "",
    tsType: tsTypeOf(field.type),
  };
}

function inputView(input: UseCaseInput): EmitFieldView {
  return {
    name: input.name,
    optionalMark: input.required === false ? "?" : "",
    tsType: input.nullable === true ? `${tsTypeOf(input.type)} | null` : tsTypeOf(input.type),
  };
}

function responseDecorator(response: EndpointResponse, resourceName: string): string {
  const description = response.error ?? (response.body === "resource" ? `the ${resourceName}` : "accepted");
  // The resource is an interface, which is a type and not a value, so it cannot
  // be handed to a decorator: the status and the description are the contract a
  // reader gets, and the shape lives in the entity file.
  return `@ApiResponse({ status: ${response.status}, description: "${description}" })`;
}

/**
 * Builds the view, or names why this document is not emitted today.
 *
 * The refusals are shape checks the structural and semantic gates cannot make:
 * they depend on what the generator is able to write, not on what the document
 * is allowed to say.
 */
export function buildView(document: EndpointDocument): EmitViewResult {
  const { endpoint, project } = document;
  const { resource, useCase } = endpoint;

  if (useCase.pattern !== "individual-query") {
    return {
      message: `the ${useCase.pattern} pattern has no emitter yet; this build writes individual-query only`,
      ok: false,
      refusal: "unsupported-pattern",
    };
  }

  if (useCase.output.kind !== "resource" || useCase.output.cardinality !== "one") {
    return {
      message: "individual-query must return one resource, and this document declares another output",
      ok: false,
      refusal: "unsupported-output",
    };
  }

  if (!IDENTIFIER_TYPES.includes(identifierTypeOf(resource))) {
    return {
      message: `the identifier type ${identifierTypeOf(resource)} has no emitter yet; uuid and string do`,
      ok: false,
      refusal: "unsupported-identifier",
    };
  }

  const bodyBinding = endpoint.request.find((binding) => binding.source === "body");
  if (bodyBinding !== undefined) {
    return {
      message: `a GET route cannot carry the body binding ${bodyBinding.name}; move it to path or query`,
      ok: false,
      refusal: "unsupported-binding",
    };
  }

  const pathBindings = endpoint.request.filter((binding) => binding.source === "path");
  if (pathBindings.length !== 1 || pathBindings[0]!.name !== resource.identifier) {
    return {
      message: `individual-query takes exactly one path parameter named ${resource.identifier}; this document declares ${pathBindings.map((binding) => binding.name).join(", ") || "none"}`,
      ok: false,
      refusal: "path-identifier-mismatch",
    };
  }

  const targets = new Set(endpoint.request.map((binding) => binding.target));
  const unbound = useCase.input.find((input) => !targets.has(input.name));
  if (unbound !== undefined) {
    return {
      message: `the use case input ${unbound.name} has no request binding, so nothing fills it`,
      ok: false,
      refusal: "unbound-input",
    };
  }

  const notFound = useCase.errors.filter((error) => error.status === 404);
  if (notFound.length === 0) {
    return {
      message: `individual-query needs one declared 404 error so a missing ${resource.name} has a code`,
      ok: false,
      refusal: "missing-not-found-error",
    };
  }
  if (notFound.length > 1) {
    return {
      message: `two declared 404 errors (${notFound.map((error) => error.code).join(", ")}) make the missing-${resource.name} answer ambiguous`,
      ok: false,
      refusal: "ambiguous-not-found-error",
    };
  }

  const version = project.api.supportedVersions[0];
  if (version === undefined) {
    return {
      message: "the document declares no supported API version",
      ok: false,
      refusal: "unsupported-version",
    };
  }

  const resourceClass = capitalize(resource.name);
  // Two identities, kept apart on purpose. The operation names the HTTP surface:
  // the controller, the DTO, the test and the summary, one file each. The use case
  // names the domain operation, and two endpoints may bind the same one, so its
  // class and its input type follow that name and not the operation's.
  const operationBase = capitalize(endpoint.operationId);
  const operationFile = kebabCase(endpoint.operationId);
  const useCaseBase = capitalize(useCase.name);
  const identifier = resource.identifier;
  const identifierClass = capitalize(identifier);
  const moduleName = endpoint.module;
  const errorsFile = `${kebabCase(resource.name)}.errors`;
  const useCaseClass = `${useCaseBase}UseCase`;
  const useCaseFile = `${kebabCase(useCase.name)}.use-case`;
  const portClass = `${resourceClass}Repository`;
  const portToken = `${resource.name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase()}_REPOSITORY`;
  const portFile = `${kebabCase(resource.name)}.repository`;
  const adapterClass = `InMemory${resourceClass}Repository`;
  const adapterFile = `in-memory-${kebabCase(resource.name)}.repository`;
  const controllerFile = `${operationFile}.controller`;
  const notFoundError = notFound[0]!;

  const errorClasses: EmitErrorClassView[] = useCase.errors.map((error) => ({
    className: errorClassOf(error.code),
    code: error.code,
    message: messageOf(error.code),
    status: error.status,
  }));

  const notFoundClass = errorClasses.find((error) => error.code === notFoundError.code)?.className;

  const validation = errorClasses.find((error) => error.code === "VALIDATION_FAILED");
  const swaggerImports = ["ApiHeader", "ApiOperation", "ApiParam", "ApiResponse", "ApiTags"].join(", ");

  return {
    ok: true,
    view: {
      absentIdentifier:
        identifierTypeOf(resource) === "uuid" ? `"${ABSENT_UUID}"` : `"missing-${resource.name}"`,
      adapterClass,
      adapterFile,
      appModuleImportLine: `import { ${capitalize(moduleName)}Module } from "./${moduleName}/${moduleName}.module.js";`,
      appModuleRegistrationLine: `${capitalize(moduleName)}Module,`,
      controllerClass: `${operationBase}Controller`,
      controllerFile,
      dtoFile: `${operationFile}.dto`,
      entityFile: `${kebabCase(resource.name)}.entity`,
      errorClasses,
      errorsFile,
      fields: resource.fields.map(fieldView),
      identifier,
      identifierClass,
      inputFields: useCase.input.map(inputView),
      inputType: `${useCaseBase}Input`,
      mappedFields: endpoint.request.map((binding) => ({ name: binding.name, target: binding.target })),
      method: endpoint.method,
      methodDecorator: METHOD_DECORATOR[endpoint.method],
      methodLower: METHOD_LOWER[endpoint.method],
      moduleClass: `${capitalize(moduleName)}Module`,
      moduleControllerLines: [`${operationBase}Controller,`],
      moduleImportLines: [
        `import { ${portToken} } from "./ports/${portFile}.js";`,
        `import { ${adapterClass} } from "./adapters/${adapterFile}.js";`,
        `import { ${operationBase}Controller } from "./${controllerFile}.js";`,
        `import { ${useCaseClass} } from "./use-cases/${useCaseFile}.js";`,
      ],
      moduleName,
      moduleProviderLines: [
        `{ provide: ${portToken}, useClass: ${adapterClass} },`,
        `${useCaseClass},`,
      ],
      nestImports: ["Controller", METHOD_DECORATOR[endpoint.method], "Param"].join(", "),
      notFoundClass: notFoundClass ?? `${resourceClass}NotFoundError`,
      notFoundCode: notFoundError.code,
      notFoundStatus: notFoundError.status,
      operation: endpoint.operationId,
      operationFile,
      parseFunction: `parse${operationBase}Request`,
      pathTemplate: endpoint.path,
      pluralName: resource.pluralName,
      portClass,
      portFile,
      portToken,
      resourceClass,
      resourceName: resource.name,
      responseDecorators: endpoint.responses.map((response) => responseDecorator(response, resource.name)),
      returnType: resourceClass,
      seedFields: resource.fields.map((field) => ({ name: field.name, value: seedValueOf(field) })),
      summary: kebabCase(endpoint.operationId).replaceAll("-", " "),
      supportedVersion: version,
      swaggerImports,
      useCaseClass,
      useCaseFile,
      validationErrorImport:
        validation === undefined
          ? 'import { DomainError } from "../../common/errors/domain-error.js";'
          : `import { ${validation.className} } from "../${errorsFile}.js";`,
      validationThrow: validation?.className ?? "DomainError",
      versionHeader: project.api.versionHeader,
      versionHeaderLower: project.api.versionHeader.toLowerCase(),
      zodFields: endpoint.request.map((binding) => ({
        name: binding.name,
        schema: zodSchemaOf(inputTypeOf(useCase.input, resource.fields, binding.target)),
      })),
    },
  };
}

function identifierTypeOf(resource: { readonly fields: readonly ResourceField[]; readonly identifier: string }): ValueType {
  return resource.fields.find((field) => field.name === resource.identifier)?.type ?? "string";
}

/**
 * The class name a code becomes: `PRODUCT_NOT_FOUND` is `ProductNotFoundError`.
 *
 * The name comes from the code alone, so a code shared by every endpoint keeps one
 * name: `VALIDATION_FAILED` stays `ValidationFailedError` and never grows a copy
 * per resource.
 */
function errorClassOf(code: string): string {
  const parts = code
    .toLowerCase()
    .split("_")
    .filter((part) => part !== "");
  return `${parts.map(capitalize).join("")}Error`;
}

function inputTypeOf(
  inputs: readonly UseCaseInput[],
  fields: readonly ResourceField[],
  target: string,
): ValueType {
  const input = inputs.find((candidate) => candidate.name === target);
  if (input !== undefined) {
    return input.type;
  }
  return fields.find((field) => field.name === target)?.type ?? "string";
}
