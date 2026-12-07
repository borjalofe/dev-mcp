import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { IncomingHttpHeaders } from "node:http";

import { DomainError } from "../common/errors/domain-error.js";
import { VERSION_EXEMPT } from "./version-exempt.decorator.js";
import {
  API_VERSION_HEADER,
  API_VERSION_PATTERN,
  SUPPORTED_API_VERSIONS,
  UNSUPPORTED_API_VERSION,
} from "./version.constants.js";

/**
 * Requires a supported version header on every route that did not opt out.
 *
 * All three failure modes raise the same domain error, so the filter answers
 * 400 with UNSUPPORTED_API_VERSION and nothing is written.
 */
@Injectable()
export class VersionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const exempt = this.reflector.getAllAndOverride<boolean>(VERSION_EXEMPT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (exempt === true) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ headers: IncomingHttpHeaders }>();
    const sent = request.headers[API_VERSION_HEADER.toLowerCase()];
    const value = Array.isArray(sent) ? sent[0] : sent;

    if (value === undefined || value.trim() === "") {
      throw new DomainError(UNSUPPORTED_API_VERSION, `the ${API_VERSION_HEADER} header is required`);
    }
    if (!API_VERSION_PATTERN.test(value)) {
      throw new DomainError(
        UNSUPPORTED_API_VERSION,
        `the ${API_VERSION_HEADER} header must be a version number`,
        [{ header: API_VERSION_HEADER, value }],
      );
    }
    if (!SUPPORTED_API_VERSIONS.includes(value)) {
      throw new DomainError(
        UNSUPPORTED_API_VERSION,
        `version ${value} is not supported by this API`,
        [{ supportedVersions: [...SUPPORTED_API_VERSIONS] }],
      );
    }

    return true;
  }
}
