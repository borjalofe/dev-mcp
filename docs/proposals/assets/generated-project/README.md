# Reference artifacts of a generated project

These files are the hand-written reference for what the generator must emit. They are not templates yet: nothing renders them, no placeholder syntax is applied, and they were not produced by any generator run.

| File | Role |
| --- | --- |
| `docker/Dockerfile` | Multistage pipeline. Runtime stages copy only from `evidence`, so no runtime image exists unless the gate passed. |
| `docker/docker-bake.hcl` | Build targets, the size-budget check and the gate self-test. No `APP_NAME`, no `ALLOW_*` switches. |
| `docker-compose.yml` | Application, PostgreSQL, an explicit migration job and a test profile for integration and e2e. |
| `.dockerignore` | Keeps `node_modules`, build output, local env files and `.npmrc` out of the build context. |
| `verify.sh` | Structural checks over the four files above. Run `sh verify.sh`. |

Paths follow the generated layout in `../../mvp-generation-contract.md` section 11 for the Dockerfile, the bake file and the Compose file. `.dockerignore` is specified in section 9 prose, not in that layout listing.

## What was actually verified

`sh verify.sh` runs twelve structural checks and prints `PASS` or `FAIL` per check:

- every `RUN` block is extracted and passes `sh -n`, and the extracted count is compared against the number of `RUN` lines so a parsing mistake cannot look like a clean run;
- every `COPY --from=` inside a `production-*` stage uses `evidence`;
- no `APP_NAME`, `ALLOW_*` or turbo leftover outside comments;
- the bake file parses, the `default` group resolves to `production-nestjs`, the `gate` group to `production-nestjs-check`, and the self-verification target sets `FAIL_SECURITY_CHECK=1`;
- `docker compose config` exits 0 with `POSTGRES_PASSWORD` set and non-zero without it;
- no literal credential appears in the Compose file, and a negative control proves that scan flags both a planted value and a planted DSN password.

The last one matters most: a check that cannot fail proves nothing, so the scanner is tested against secrets that must be detected.

## Defects found by independent verification and corrected here

- The runtime inherited development dependencies. `evidence` copied the production tree over the build tree, and a Docker `COPY` into an existing directory merges instead of replacing, so devDependencies reached the image. `evidence` now removes `node_modules` before copying and asserts the tree exists.
- The self-verification control was opt-in and only matched the exact string `1`. It now also runs as the `security-check-self-test` bake target and group, so CI can execute it instead of nobody owning it.
- The size check divided without guarding the measurement: a failed `du` produced an empty value, arithmetic read it as zero, and the budget passed silently reporting 0 MiB. It now rejects a non-numeric measurement and rounds up.
- `.npmrc` was scannable in the image but not excluded from the build context, so a token-bearing file could be baked in anyway.

Two claims were overstated and are now narrower: the gate proves the reports exist, not that the suite was non-empty, so the jest configuration must set `passWithNoTests: false`; and `.dockerignore` is not part of the section 11 layout listing.

## What was not verified

No image was built. There is no application source here to build: `pnpm install`, `prisma generate`, the Nest build, the unit suite, the coverage artifacts, `du` size reports, `docker compose up`, migrations, integration and e2e tests against PostgreSQL all remain unexecuted. `MAX_RUNTIME_MB=200` is a placeholder default, not a measured figure, and `postgres:18.7` is a tag to confirm when the first image is actually built.

Two assumptions are baked into the Dockerfile and need a build to hold: that the production-only install needs no Prisma schema at install time, and that the `prisma-client` generator output is compiled into `dist/` so the runtime does not regenerate it.
