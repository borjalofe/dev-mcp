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
  EndpointPattern,
  EndpointResponse,
  HttpMethod,
  RequestBinding,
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
  | "unexpected-not-found-error"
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

/** One parameter of the query surface a collection route accepts. */
export type EmitQueryFieldView = {
  readonly description: string;
  /** The key as it travels in the URL, which is also the swagger parameter name. */
  readonly name: string;
  readonly schema: string;
  readonly swaggerType: string;
  /** The same key as a zod object literal key, quoted when it carries a dot. */
  readonly zodName: string;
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
  readonly acceptsBody: boolean;
  readonly adapterClass: string;
  readonly adapterFile: string;
  readonly appModuleImportLine: string;
  readonly appModuleRegistrationLine: string;
  readonly bodySample: string;
  readonly controllerClass: string;
  readonly controllerFile: string;
  readonly dtoFile: string;
  readonly dtoRawType: string;
  readonly entityFile: string;
  readonly errorClasses: readonly EmitErrorClassView[];
  readonly errorsFile: string;
  readonly fields: readonly EmitFieldView[];
  readonly filterFields: readonly string[];
  readonly filterSeedText: string;
  readonly hasQueryGrammar: boolean;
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
  readonly otherFields: readonly EmitSeedFieldView[];
  readonly parseFunction: string;
  readonly pathTemplate: string;
  readonly pattern: EndpointPattern;
  readonly pluralName: string;
  readonly portClass: string;
  readonly portFile: string;
  readonly portToken: string;
  readonly queryDecorators: readonly string[];
  readonly resourceClass: string;
  readonly resourceName: string;
  readonly responseDecorators: readonly string[];
  readonly returnsCollection: boolean;
  readonly returnsResource: boolean;
  readonly returnType: string;
  readonly searchableFields: string;
  readonly seedFields: readonly EmitSeedFieldView[];
  readonly sortField: string;
  readonly summary: string;
  readonly supportedVersion: string;
  readonly swaggerImports: string;
  readonly updateAssignments: readonly string[];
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

/** The patterns this build can write today. The remaining one refuses by name. */
const EMITTED_PATTERNS: readonly EndpointPattern[] = [
  "individual-query",
  "collection-query",
  "field-update",
];

const UPDATED_UUID = "6f1b6b1e-9a1e-4b1e-8a1b-000000000002";
const UPDATED_DATE = "2026-02-02T00:00:00.000Z";

/** The types a case-insensitive search can look into, because they carry text. */
const SEARCHABLE_TYPES: readonly ValueType[] = ["email", "string"];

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

/**
 * The zod schema a JSON body field maps to.
 *
 * A body is already typed, so there is no carrier to coerce: a boolean is a
 * boolean and not the string "true". Only the path and query carriers travel as
 * text, which is why {@link zodSchemaOf} keeps its own table.
 */
export function zodBodySchemaOf(type: ValueType): string {
  switch (type) {
    case "boolean":
      return "z.boolean()";
    case "number":
      return "z.number()";
    case "uuid":
      return "z.uuid()";
    case "email":
      return "z.email()";
    default:
      return "z.string()";
  }
}

/** The value the generated e2e writes, always different from the seed literal. */
export function updatedValueOf(type: ValueType, name: string): string {
  switch (type) {
    case "boolean":
      return "false";
    case "date":
      return `"${UPDATED_DATE}"`;
    case "email":
      return '"updated@example.test"';
    case "number":
      return "2";
    case "uuid":
      return `"${UPDATED_UUID}"`;
    default:
      return `"updated-${name}"`;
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

  if (!EMITTED_PATTERNS.includes(useCase.pattern)) {
    return {
      message: `the ${useCase.pattern} pattern has no emitter yet; this build writes ${enumerated(EMITTED_PATTERNS)}`,
      ok: false,
      refusal: "unsupported-pattern",
    };
  }

  // The body is what makes an update an update: the fields to change travel in it.
  const acceptsBody = useCase.pattern === "field-update";
  // A collection route pages over its records, so its query carries the grammar and
  // no path parameter ever reaches it.
  const hasQueryGrammar = useCase.pattern === "collection-query";
  const returnsCollection =
    useCase.output.kind === "resource" && useCase.output.cardinality === "many";
  const returnsResource = useCase.output.kind === "resource" && useCase.output.cardinality === "one";

  if (hasQueryGrammar && !returnsCollection) {
    return {
      message: `collection-query must return many resources, and this document declares another output`,
      ok: false,
      refusal: "unsupported-output",
    };
  }

  if (!acceptsBody && !hasQueryGrammar && !returnsResource) {
    return {
      message: `individual-query must return one resource, and this document declares another output`,
      ok: false,
      refusal: "unsupported-output",
    };
  }

  if (acceptsBody && !returnsResource && useCase.output.kind !== "none") {
    return {
      message: `field-update must return one resource or nothing, and this document declares another output`,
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

  const bodyBindings = endpoint.request.filter((binding) => binding.source === "body");
  if (acceptsBody && bodyBindings.length === 0) {
    return {
      message: `field-update needs at least one body binding carrying the fields to change, and this document declares none`,
      ok: false,
      refusal: "unsupported-binding",
    };
  }

  const bodyBinding = bodyBindings[0];
  if (!acceptsBody && bodyBinding !== undefined) {
    return {
      message: `a ${endpoint.method} route cannot carry the body binding ${bodyBinding.name}; move it to path or query`,
      ok: false,
      refusal: "unsupported-binding",
    };
  }

  const queryBindings = endpoint.request.filter((binding) => binding.source === "query");
  if (hasQueryGrammar && queryBindings.length > 0) {
    return {
      message: `collection-query builds its query surface from the resource fields, so the declared query binding ${queryBindings.map((binding) => binding.name).join(", ")} would duplicate it`,
      ok: false,
      refusal: "unsupported-binding",
    };
  }

  const pathBindings = endpoint.request.filter((binding) => binding.source === "path");
  if (hasQueryGrammar) {
    if (pathBindings.length > 0) {
      return {
        message: `collection-query takes no path parameter, and this document declares ${pathBindings.map((binding) => binding.name).join(", ")}`,
        ok: false,
        refusal: "path-identifier-mismatch",
      };
    }
  } else if (pathBindings.length !== 1 || pathBindings[0]!.name !== resource.identifier) {
    return {
      message: `${useCase.pattern} takes exactly one path parameter named ${resource.identifier}; this document declares ${pathBindings.map((binding) => binding.name).join(", ") || "none"}`,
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
  if (hasQueryGrammar) {
    // A collection has no identifier and therefore no single record to miss, so a
    // declared 404 would promise a status the route can never answer with.
    if (notFound.length > 0) {
      return {
        message: `collection-query has no single ${resource.name} to miss, so the declared 404 (${notFound.map((error) => error.code).join(", ")}) would never be answered`,
        ok: false,
        refusal: "unexpected-not-found-error",
      };
    }
  } else {
    if (notFound.length === 0) {
      return {
        message: `${useCase.pattern} needs one declared 404 error so a missing ${resource.name} has a code`,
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
  // The file lists the failures this use case names, so it is named after the use
  // case rather than after the resource. A resource-wide name hands one path to
  // every route of the resource, so the first document whose error set differs -
  // a collection that answers no 404 - would be refused as a conflict with its own
  // siblings; an operation-wide name would split the file between two routes that
  // share one use case and rewrite it once per route.
  const errorsFile = `${kebabCase(useCase.name)}.errors`;
  const useCaseClass = `${useCaseBase}UseCase`;
  const useCaseFile = `${kebabCase(useCase.name)}.use-case`;
  const portClass = `${resourceClass}Repository`;
  const portToken = `${resource.name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase()}_REPOSITORY`;
  const portFile = `${kebabCase(resource.name)}.repository`;
  const adapterClass = `InMemory${resourceClass}Repository`;
  const adapterFile = `in-memory-${kebabCase(resource.name)}.repository`;
  const controllerFile = `${operationFile}.controller`;
  const notFoundError = notFound[0];
  // A collection answers no 404, so the three fields below stay empty instead of
  // pretending a code exists; the templates that print them belong to the patterns
  // that declare one.
  const queryFields = hasQueryGrammar ? queryFieldsOf(resource) : [];
  const identifierField = resource.fields.find((field) => field.name === resource.identifier);

  // The DTO validates the whole request, so the controller hands it every carrier
  // at once and gets one typed input back. A path value arrives as text and is
  // coerced; a body value keeps the type the document declares.
  const dtoBindings = endpoint.request;
  const updateAssignments = useCase.input
    .filter((input) => input.name !== identifier)
    .map((input) => `${input.name}: input.${input.name},`);
  const bodyProperties = bodyBindings.map(
    (binding) =>
      `${binding.name}: ${updatedValueOf(inputTypeOf(useCase.input, resource.fields, binding.target), binding.name)}`,
  );
  const nestImports = [
    "Controller",
    METHOD_DECORATOR[endpoint.method],
    ...(hasQueryGrammar ? ["Query"] : ["Param"]),
    ...(acceptsBody ? ["Body"] : []),
  ].join(", ");

  const errorClasses: EmitErrorClassView[] = useCase.errors.map((error) => ({
    className: errorClassOf(error.code),
    code: error.code,
    message: messageOf(error.code),
    status: error.status,
  }));

  const notFoundClass =
    notFoundError === undefined
      ? undefined
      : errorClasses.find((error) => error.code === notFoundError.code)?.className;

  const validation = errorClasses.find((error) => error.code === "VALIDATION_FAILED");
  const swaggerImports = [
    "ApiHeader",
    "ApiOperation",
    ...(hasQueryGrammar ? ["ApiQuery"] : ["ApiParam"]),
    "ApiResponse",
    "ApiTags",
  ].join(", ");

  return {
    ok: true,
    view: {
      absentIdentifier:
        identifierTypeOf(resource) === "uuid" ? `"${ABSENT_UUID}"` : `"missing-${resource.name}"`,
      adapterClass,
      adapterFile,
      acceptsBody,
      appModuleImportLine: `import { ${capitalize(moduleName)}Module } from "./${moduleName}/${moduleName}.module.js";`,
      appModuleRegistrationLine: `${capitalize(moduleName)}Module,`,
      bodySample: `{ ${bodyProperties.join(", ")} }`,
      controllerClass: `${operationBase}Controller`,
      controllerFile,
      dtoFile: `${operationFile}.dto`,
      dtoRawType: acceptsBody ? "Record<string, unknown>" : "Record<string, string | undefined>",
      entityFile: `${kebabCase(resource.name)}.entity`,
      errorClasses,
      errorsFile,
      fields: resource.fields.map(fieldView),
      filterFields: hasQueryGrammar ? resource.fields.map((field) => field.name) : [],
      filterSeedText: identifierField === undefined ? SEED_UUID : plainSeedValueOf(identifierField),
      hasQueryGrammar,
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
      nestImports,
      notFoundClass: notFoundClass ?? `${resourceClass}NotFoundError`,
      notFoundCode: notFoundError?.code ?? "",
      notFoundStatus: notFoundError?.status ?? 0,
      operation: endpoint.operationId,
      operationFile,
      otherFields: resource.fields.map((field) => ({
        name: field.name,
        value: updatedValueOf(field.type, field.name),
      })),
      parseFunction: `parse${operationBase}Request`,
      pathTemplate: endpoint.path,
      pattern: useCase.pattern,
      pluralName: resource.pluralName,
      portClass,
      portFile,
      portToken,
      queryDecorators: queryFields.map(queryDecoratorOf),
      resourceClass,
      resourceName: resource.name,
      responseDecorators: endpoint.responses.map((response) => responseDecorator(response, resource.name)),
      returnsCollection,
      returnsResource,
      returnType: returnsCollection
        ? `Container<${resourceClass}>`
        : returnsResource
          ? resourceClass
          : "void",
      searchableFields: resource.fields
        .filter((field) => SEARCHABLE_TYPES.includes(field.type))
        .map((field) => `"${field.name}"`)
        .join(", "),
      seedFields: resource.fields.map((field) => ({ name: field.name, value: seedValueOf(field) })),
      sortField:
        resource.fields.find((field) => SEARCHABLE_TYPES.includes(field.type))?.name ?? identifier,
      summary: kebabCase(endpoint.operationId).replaceAll("-", " "),
      supportedVersion: version,
      swaggerImports,
      updateAssignments,
      useCaseClass,
      useCaseFile,
      validationErrorImport:
        validation === undefined
          ? 'import { DomainError } from "../../common/errors/domain-error.js";'
          : `import { ${validation.className} } from "../${errorsFile}.js";`,
      validationThrow: validation?.className ?? "DomainError",
      versionHeader: project.api.versionHeader,
      versionHeaderLower: project.api.versionHeader.toLowerCase(),
      zodFields: hasQueryGrammar
        ? queryFields.map((field) => ({ name: field.zodName, schema: field.schema }))
        : dtoBindings.map((binding) => ({
            name: binding.name,
            schema: schemaForBinding(binding, useCase.input, resource.fields),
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

/**
 * The schema one request field is validated with.
 *
 * A body field keeps its declared type and its declared optionality; a path or
 * query field arrives as text and is coerced. The distinction lives here so the
 * DTO template never has to know which carrier it is looking at.
 */
function schemaForBinding(
  binding: RequestBinding,
  inputs: readonly UseCaseInput[],
  fields: readonly ResourceField[],
): string {
  const type = inputTypeOf(inputs, fields, binding.target);
  const input = inputs.find((candidate) => candidate.name === binding.target);

  if (binding.source !== "body") {
    return zodSchemaOf(type);
  }

  const base = `${zodBodySchemaOf(type)}${input?.nullable === true ? ".nullable()" : ""}`;
  return input?.required === false ? `${base}.optional()` : base;
}

/** A list written as a sentence: `a, b and c`. */
function enumerated(values: readonly string[]): string {
  if (values.length <= 1) {
    return values.join("");
  }
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

/** A query key that carries a dot is written as a quoted zod object key. */
function quotedKey(name: string): string {
  return name.includes(".") ? `"${name}"` : name;
}

/** The order a collection accepts: one declared field and one direction, spelled out. */
function sortEnumOf(fields: readonly ResourceField[]): string {
  const values = fields.flatMap((field) => [`"${field.name}:asc"`, `"${field.name}:desc"`]);
  return `z.enum([${values.join(", ")}])`;
}

/** The schema one filter value is read with, derived from the field's own type. */
function filterSchemaOf(type: ValueType): string {
  switch (type) {
    case "date":
      return "z.iso.datetime()";
    case "email":
      return "z.email()";
    default:
      return zodSchemaOf(type);
  }
}

/** The swagger type a query value is documented with. */
function swaggerTypeOf(type: ValueType): string {
  switch (type) {
    case "boolean":
      return "Boolean";
    case "number":
      return "Number";
    default:
      return "String";
  }
}

/**
 * The query surface a collection route accepts.
 *
 * The grammar belongs to the pattern rather than to the document: one page, one
 * size, one search, one order and one filter per field the resource declares. A
 * document cannot widen or narrow it, so two documents for one resource cannot
 * disagree about what the route accepts.
 */
function queryFieldsOf(resource: {
  readonly fields: readonly ResourceField[];
}): EmitQueryFieldView[] {
  const fixed: EmitQueryFieldView[] = [
    {
      description: "The page to read, starting at 1.",
      name: "page",
      schema: "z.coerce.number().optional()",
      swaggerType: "Number",
      zodName: "page",
    },
    {
      description: "The page size: 25 by default, 100 at most.",
      name: "pageSize",
      schema: "z.coerce.number().optional()",
      swaggerType: "Number",
      zodName: "pageSize",
    },
    {
      description: "Text matched, case-insensitively, inside the text fields.",
      name: "q",
      schema: "z.string().optional()",
      swaggerType: "String",
      zodName: "q",
    },
    {
      description: "Order the page by one field and one direction: <field>:asc or <field>:desc.",
      name: "sort",
      schema: `${sortEnumOf(resource.fields)}.optional()`,
      swaggerType: "String",
      zodName: "sort",
    },
  ];

  const filters = resource.fields.map((field) => {
    const name = `filter.${field.name}`;
    return {
      description: `Keep only the records whose ${field.name} equals this value.`,
      name,
      schema: `${filterSchemaOf(field.type)}.optional()`,
      swaggerType: swaggerTypeOf(field.type),
      zodName: quotedKey(name),
    };
  });

  return [...fixed, ...filters];
}

function queryDecoratorOf(field: EmitQueryFieldView): string {
  return `@ApiQuery({ name: "${field.name}", required: false, type: ${field.swaggerType}, description: "${field.description}" })`;
}

/** The seed literal without its TypeScript quotes, so it can travel in a URL. */
function plainSeedValueOf(field: ResourceField): string {
  const literal = seedValueOf(field);
  return literal.startsWith('"') ? literal.slice(1, -1) : literal;
}
