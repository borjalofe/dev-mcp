import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";

import { DomainErrorFilter } from "./common/errors/domain-error.filter.js";
import { HealthModule } from "./health/health.module.js";
import { VersionGuard } from "./version/version.guard.js";

@Module({
  imports: [HealthModule],
  providers: [
    {
      // Every route requires the version header unless it opts out with @VersionExempt().
      provide: APP_GUARD,
      useClass: VersionGuard,
    },
    {
      // One place turns a domain error code into an HTTP status and a stable body.
      provide: APP_FILTER,
      useClass: DomainErrorFilter,
    },
  ],
})
export class AppModule {}
