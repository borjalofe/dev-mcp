# syntax=docker/dockerfile:1.7
#
# Reference Dockerfile for a generated single-application project.
#
# Chain: tools -> deps -> builder -> security-check -> evidence -> production-nestjs
# A runtime image exists only when the gate passed: every production stage copies
# from `evidence`, never from the build workspace.
#
# Required package.json scripts: build, test, test:cov.
# Required test artifacts: coverage/coverage-summary.json and test-results/junit.xml.
# The `tools` stage fails the build when a script or the pnpm pin is missing.
# The gate proves those two reports exist; it cannot prove the suite was not empty, so
# the generated jest configuration must set `passWithNoTests: false` and a zero-test run
# must fail instead of writing an empty report.
#
# Secret scanning has two layers. This file rejects dangerous file NAMES that would
# enter the image. CI scans the CONTENT of versioned files, because `.env` and
# similar paths are excluded by .dockerignore and never reach this build context.

ARG NODE_VERSION=22.23.5

FROM node:${NODE_VERSION}-bookworm AS tools
WORKDIR /app
ENV CI=true
COPY package.json ./
RUN node --input-type=module --eval "import { readFile } from 'node:fs/promises'; const p = JSON.parse(await readFile('package.json', 'utf8')); const scripts = p.scripts || {}; const missing = ['build', 'test', 'test:cov'].filter((n) => !scripts[n]); if (missing.length) { console.error('missing required scripts: ' + missing.join(', ')); process.exit(1); } if (!String(p.packageManager || '').startsWith('pnpm@')) { console.error('packageManager must pin pnpm, for example pnpm@10.0.0'); process.exit(1); } console.log('pnpm pinned by packageManager: ' + p.packageManager);"
RUN corepack enable pnpm

FROM tools AS deps
COPY pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY . .
RUN pnpm exec prisma generate
RUN pnpm run build

FROM tools AS prod-deps
COPY pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM builder AS security-check
ARG FAIL_SECURITY_CHECK=0
RUN set -eu; \
    scan() { \
      find . -path ./node_modules -prune -o -path ./.git -prune -o -type f \
        \( -name '*.pem' -o -name '*.key' -o -name '*.p12' -o -name '*.pfx' \
           -o -name 'id_rsa*' -o -name 'id_ed25519*' -o -name '.env' -o -name '.env.*' \
           -o -name '.npmrc' -o -name '*.secret' \) -print; \
    }; \
    if [ "${FAIL_SECURITY_CHECK}" = "1" ]; then \
      printf 'self-verification canary\n' > ./self-verification-canary.pem; \
      echo 'FAIL_SECURITY_CHECK=1: the gate must now reject self-verification-canary.pem'; \
    fi; \
    found="$(scan)"; \
    if [ -n "${found}" ]; then \
      echo 'security check failed: forbidden file names in the build context'; \
      echo "${found}"; \
      exit 1; \
    fi; \
    if [ "${FAIL_SECURITY_CHECK}" = "1" ]; then \
      echo 'self-verification failed: the file scan accepted a canary'; \
      exit 1; \
    fi
RUN pnpm run test:cov
RUN set -eu; \
    test -s coverage/coverage-summary.json || { echo 'coverage summary missing'; exit 1; }; \
    test -s test-results/junit.xml || { echo 'test results missing'; exit 1; }

FROM security-check AS evidence
# `deps` installed dev and prod dependencies; a COPY into an existing directory merges
# and never deletes, so the build tree must be dropped before the production tree lands.
RUN rm -rf /app/node_modules
COPY --from=prod-deps /app/node_modules ./node_modules
RUN set -eu; \
    test -d /app/node_modules || { echo 'production dependency tree missing'; exit 1; }; \
    mkdir -p reports; \
    printf 'PASS\n' > reports/gates.txt; \
    ( cd /app && sha256sum reports/gates.txt coverage/coverage-summary.json test-results/junit.xml > reports/manifest.sha256 ); \
    printf 'gates=PASS\n' > reports/SUMMARY.txt
RUN set -eu; \
    cd /app; \
    sha256sum --check reports/manifest.sha256

FROM node:${NODE_VERSION}-bookworm-slim AS production-nestjs
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=evidence /app/package.json ./package.json
COPY --from=evidence /app/node_modules ./node_modules
COPY --from=evidence /app/dist ./dist
COPY --from=evidence /app/reports ./reports
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "--input-type=module", "--eval", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM production-nestjs AS production-nestjs-check
ARG MAX_RUNTIME_MB=200
USER root
RUN set -eu; \
    mkdir -p /app/reports/runtime; \
    size_kb="$(du -sk /app | cut -f1)"; \
    case "${size_kb}" in \
      ''|*[!0-9]*) echo "size measurement failed: '${size_kb}'"; exit 1 ;; \
    esac; \
    size_mb="$(( (size_kb + 1023) / 1024 ))"; \
    printf 'runtime_app_tree_mb=%s\nbudget_mb=%s\n' "${size_mb}" "${MAX_RUNTIME_MB}" > /app/reports/runtime/RUNTIME.txt; \
    echo "application tree: ${size_mb} MiB, budget ${MAX_RUNTIME_MB} MiB"; \
    if [ "${size_mb}" -gt "${MAX_RUNTIME_MB}" ]; then \
      echo 'runtime size budget exceeded'; \
      exit 1; \
    fi; \
    for leaked in /app/.turbo /app/.pnpm-store /app/dist/.cache /app/node_modules/.cache; do \
      if [ -e "${leaked}" ]; then echo "leaked build output: ${leaked}"; exit 1; fi; \
    done
