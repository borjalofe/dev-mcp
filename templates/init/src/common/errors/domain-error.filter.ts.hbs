import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
  type HttpStatus,
} from "@nestjs/common";
import type { ServerResponse } from "node:http";

import { DomainError } from "./domain-error.js";
import { errorBody } from "./error-body.js";
import { codeForStatus, INTERNAL_ERROR, statusForCode } from "./error-status.js";

/**
 * Turns every failure into the stable error body.
 *
 * A domain error keeps its code and gets the status registered for it. A Nest
 * HTTP exception keeps its status and gains a code. Anything else is a defect on
 * our side: it answers 500 with a generic message and the detail goes to the log,
 * never to the client.
 */
@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(DomainErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();

    if (exception instanceof DomainError) {
      this.send(response, statusForCode(exception.code), exception.code, exception.message, exception.details);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      this.send(response, status, codeForStatus(status), exception.message);
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
    this.send(response, 500, INTERNAL_ERROR, "the server could not complete the request");
  }

  private send(
    response: ServerResponse,
    status: number,
    code: string,
    message: string,
    details: readonly unknown[] = [],
  ): void {
    const body = JSON.stringify(errorBody(code, message, details));
    response.statusCode = status as HttpStatus;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(body);
  }
}
