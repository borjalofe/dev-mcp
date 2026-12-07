import { Controller, Get } from "@nestjs/common";

import { VersionExempt } from "../version/version-exempt.decorator.js";

/**
 * Operational endpoints. Both are exempt from the version header, do not appear
 * in the versioned OpenAPI operations, and never touch stored data.
 */
@Controller("health")
@VersionExempt()
export class HealthController {
  /** Liveness: the process is running. Never depends on a dependency. */
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  /**
   * Readiness: the process can serve traffic.
   *
   * This project has no dependency to check yet, so readiness and liveness
   * answer the same thing. The first adapter adds the check here; the contract
   * of a 503 carrying {"status":"unavailable"} is what it must honour.
   */
  @Get("ready")
  ready(): { status: "ok" } {
    return { status: "ok" };
  }
}
