import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { DomainError } from "../../src/common/errors/domain-error.js";
import { VERSION_EXEMPT } from "../../src/version/version-exempt.decorator.js";
import { VersionGuard } from "../../src/version/version.guard.js";

const guard = new VersionGuard(new Reflector());

function context(headers: Record<string, string | string[] | undefined>, exempt = false): ExecutionContext {
  const handler = (): void => undefined;
  if (exempt) {
    Reflect.defineMetadata(VERSION_EXEMPT, true, handler);
  }
  return {
    getHandler: () => handler,
    getClass: () => class Target {},
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

function refusalOf(run: () => boolean): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("VersionGuard", () => {
  it("lets a supported version through", () => {
    expect(guard.canActivate(context({ "x-api-version": "1" }))).toBe(true);
  });

  it("lets an exempt handler through with no header at all", () => {
    expect(guard.canActivate(context({}, true))).toBe(true);
  });

  it("refuses a missing header with UNSUPPORTED_API_VERSION", () => {
    const error = refusalOf(() => guard.canActivate(context({})));

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("UNSUPPORTED_API_VERSION");
  });

  it("refuses a malformed header", () => {
    const error = refusalOf(() => guard.canActivate(context({ "x-api-version": "one" })));

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("UNSUPPORTED_API_VERSION");
  });

  it("refuses an unsupported version", () => {
    const error = refusalOf(() => guard.canActivate(context({ "x-api-version": "9" })));

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("UNSUPPORTED_API_VERSION");
  });
});
