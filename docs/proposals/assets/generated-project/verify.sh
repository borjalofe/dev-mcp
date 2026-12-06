#!/bin/sh
# Structural checks for the reference artifacts in this directory.
#
#   sh verify.sh
#
# These checks need Docker CLI, the buildx plugin and the Compose plugin. They read the
# files and resolve their metadata; nothing is built and no image is produced.
# A real build remains the only proof of the runtime contract.

set -eu

cd "$(dirname "$0")"
failures=0

pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }
finish() {
  printf '\n'
  if [ "${failures}" -eq 0 ]; then
    echo 'RESULT: ALL CHECKS PASSED'
    exit 0
  fi
  echo "RESULT: ${failures} CHECK(S) FAILED"
  exit 1
}

# A stale TMPDIR breaks mktemp and everything that follows. Say so instead of dying
# halfway through the checks.
if [ -n "${TMPDIR:-}" ] && [ ! -d "${TMPDIR}" ]; then
  echo "note: TMPDIR pointed at a missing directory (${TMPDIR}); using /tmp"
  TMPDIR=/tmp
  export TMPDIR
fi
scratch="$(mktemp -d 2>/dev/null)" || {
  fail 'cannot create a scratch directory'
  finish
}
trap 'rm -rf "${scratch}"' EXIT

# 1. Every RUN block is syntactically valid shell.
blocks="$(
  awk '
    /^RUN / {
      line = $0; sub(/^RUN /, "", line)
      if (line ~ /\\[[:space:]]*$/) { block = line; collecting = 1 }
      else { print line "\n---END---"; collecting = 0 }
      next
    }
    collecting {
      block = block "\n" $0
      if ($0 !~ /\\[[:space:]]*$/) { print block "\n---END---"; collecting = 0 }
    }
  ' docker/Dockerfile
)"
declared="$(grep -c '^RUN ' docker/Dockerfile)"
count="$(printf '%s\n' "${blocks}" | grep -c -- '---END---' || true)"
if [ "${count}" -ge 1 ] && [ "${count}" -eq "${declared}" ]; then
  pass "extracted ${count} RUN blocks, matching ${declared} RUN lines"
else
  fail "extracted ${count} RUN blocks for ${declared} RUN lines"
fi

printf '%s\n' "${blocks}" | awk -v dir="${scratch}" '
  /^---END---$/ { n++; next }
  { print > (dir "/block-" n ".sh") }
'
invalid=0
found=0
for block in "${scratch}"/block-*.sh; do
  [ -e "${block}" ] || continue
  found=$((found + 1))
  if ! sh -n "${block}"; then
    invalid=$((invalid + 1))
    fail "shell syntax: ${block}"
  fi
done
if [ "${found}" -eq 0 ]; then
  fail 'no RUN block was written for shell syntax checking'
elif [ "${invalid}" -eq 0 ]; then
  pass "every RUN block passes sh -n (${found} blocks)"
fi

# 2. Runtime stages copy only from `evidence`.
leaks="$(
  awk '
    /^FROM / { stage = $NF; next }
    /--from=/ {
      split($0, parts, "--from=");
      split(parts[2], source, /[[:space:]]/);
      if (stage ~ /^production-/ && source[1] != "evidence") print stage ": " source[1]
    }
  ' docker/Dockerfile
)"
if [ -z "${leaks}" ]; then
  pass 'runtime stages copy only from evidence'
else
  fail "runtime stage copies from a pre-gate stage:
${leaks}"
fi

# 3. No monorepo leftovers, ignoring comments that *name* them.
stripped="$(sed -e 's/[[:space:]]*#.*$//' -e 's|[[:space:]]*//.*$||' \
  docker/Dockerfile docker/docker-bake.hcl docker-compose.yml)"
if printf '%s\n' "${stripped}" |
  grep -qE 'APP_NAME|ALLOW_MISSING_TESTS|ALLOW_DEGRADED_GATE|TURBO_TELEMETRY|turbo\.json|COPY turbo'; then
  fail 'a monorepo leftover (APP_NAME, ALLOW_* or turbo) is still present'
else
  pass 'no APP_NAME, ALLOW_* or turbo leftovers outside comments'
fi

# 4. Bake file parses and resolves the documented groups.
if bake="$(docker buildx bake -f docker/docker-bake.hcl --print 2>/dev/null)"; then
  pass 'bake file parses'
  if printf '%s' "${bake}" | grep -q '"production-nestjs"'; then
    pass 'default group resolves to production-nestjs'
  else
    fail 'default group does not resolve to production-nestjs'
  fi
  if gate="$(docker buildx bake -f docker/docker-bake.hcl --print gate 2>/dev/null)" &&
    printf '%s' "${gate}" | grep -q '"production-nestjs-check"'; then
    pass 'gate group resolves to production-nestjs-check'
  else
    fail 'gate group does not resolve to production-nestjs-check'
  fi
  if self="$(docker buildx bake -f docker/docker-bake.hcl --print self-verification 2>/dev/null)" &&
    printf '%s' "${self}" | grep -q '"FAIL_SECURITY_CHECK": "1"'; then
    pass 'self-verification target sets FAIL_SECURITY_CHECK=1'
  else
    fail 'self-verification target does not set FAIL_SECURITY_CHECK=1'
  fi
else
  fail 'bake file does not parse'
fi

# 5. Compose is fail-closed on the missing credential and valid with it.
if POSTGRES_PASSWORD=verification-only docker compose config -q >/dev/null 2>&1; then
  pass 'compose config succeeds with POSTGRES_PASSWORD set'
else
  fail 'compose config fails with POSTGRES_PASSWORD set'
fi
if env -u POSTGRES_PASSWORD docker compose config -q >/dev/null 2>&1; then
  fail 'compose config succeeded without POSTGRES_PASSWORD'
else
  pass 'compose config refuses to run without POSTGRES_PASSWORD'
fi

# 6. No literal credential in the Compose file. A value counts as literal only when it
# does not start with an interpolation, and a DSN password must be interpolated.
credential_scan() {
  awk '
    /^[[:space:]]*[A-Za-z_]+:[[:space:]]*[^[:space:]]/ {
      key = tolower($1); sub(/:$/, "", key); value = $2
      if (key ~ /password|secret|token|_key/ && value !~ /^\$\{/) { print FILENAME ":" FNR ": literal value for " key }
      if (match($0, /:\/\/[^@[:space:]]*@/)) {
        userinfo = substr($0, RSTART + 3, RLENGTH - 4)
        if (userinfo ~ /:/) {
          split(userinfo, halves, ":")
          if (halves[2] !~ /^\$\{/) { print FILENAME ":" FNR ": literal DSN password" }
        }
      }
    }
  ' "$1"
}
if literal_creds="$(credential_scan docker-compose.yml)"; then
  if [ -z "${literal_creds}" ]; then
    pass 'no literal credential value in docker-compose.yml'
  else
    fail "literal credential in docker-compose.yml:
${literal_creds}"
  fi
else
  fail 'credential scan failed to run'
fi

# 6b. Negative control: the same scan must flag a planted literal, or the pass above
# proves nothing. A check that cannot fail is worse than no check.
planted="${scratch}/compose-literal.yml"
sed -e 's|POSTGRES_PASSWORD: .*|POSTGRES_PASSWORD: hunter2|' docker-compose.yml > "${planted}"
planted_dsn="${scratch}/compose-literal-dsn.yml"
sed -e 's|postgresql://${POSTGRES_USER:-app}:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set}@db|postgresql://app:hunter2@db|' \
  docker-compose.yml > "${planted_dsn}"
if [ -n "$(credential_scan "${planted}")" ] && [ -n "$(credential_scan "${planted_dsn}")" ]; then
  pass 'credential scan detects a planted literal value and a planted DSN password'
else
  fail 'credential scan did not detect a planted secret, so its pass is meaningless'
fi

printf '\n'
finish
