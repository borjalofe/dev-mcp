# ADR core.009 - The audit gate runs at moderate, and two pins clear the tree

- Status: accepted
- Date: 2026-12-12
- Work unit: issue 41

## Context

The security review workflow gates the dependency tree with `npm audit`, and until
this work unit it asked for `--audit-level=high`. On the committed lockfile that
command exits 0 while eighteen moderate advisories stand, so the job reported green
about a tree the tool itself called vulnerable. A gate that passes over findings it
was never asked about measures nothing: the number it protects is not the number the
job prints.

Nothing else cleared them either. Dependabot security updates are enabled, and its
update runs for these packages fail with `Dependabot encountered an error performing
the update`, because the only remediation path npm offers downgrades `jest` from
`30.5.2` to `30.4.2` and Dependabot will not open a pull request that downgrades a
dependency.

The findings came from two families, and both reach this project only through
development dependencies:

- `glob <= 14.0.5` carries an `AbortSignal` cancellation bypass, where a filesystem
  read continues after the signal that should have aborted it, an `ignore` list
  without the `braceExpandMax` limit the `pattern` side already applies, and an
  absolute `ignore` pattern that is silently bypassed when `root` or `cwd` contains
  braces.
- `minimatch 7.0.0 - 11.0.7` carries a denial of service through globparts
  amplification and an `escape()` whose output matches more or less than its literal
  input.

The other sixteen entries are those same advisories propagating through the jest
packages that depend on them.

## Decision

1. `package.json` pins the patched lines with `overrides`: `glob` to `^15.0.3` and
   `minimatch` to `^11.0.12`, and the lockfile is regenerated from them. Measured on
   this tree: the advisory count goes from eighteen moderate to zero, with the sixteen
   suites and two hundred tests still green and the type check still clean.
2. The `audit` job gates at `--audit-level=moderate`, which is the severity those
   advisories were published under. The job now fails on what it reports instead of
   passing over it.
3. Two tests pin the decision. `test/unit/dependency-policy.test.ts` fails if either
   override disappears, if the lockfile resolves an instance below the pinned floor,
   or if either package reaches the runtime dependencies.
   `test/unit/security-workflow.test.ts` fails if the audit step drops below
   `moderate`.
4. `dependency-review` keeps `fail-on-severity: high`. It reviews what a change adds,
   not what the lockfile already contains, and the `audit` job now reviews the whole
   tree at `moderate` on the same pull request. Lowering the diff gate as well would
   restate the same verdict with less context, about the one scope where a finding is
   most likely to be intentional.
5. `jest` is not downgraded. The jest entries in the report are the two families
   above, seen through jest's dependencies, and pinning the families clears them.

## Alternatives considered

- **Pin only `minimatch`.** Measured: eighteen advisories left, because the pin
  `^10.2.2` resolves `10.2.6`, and `10.2.6` sits inside the vulnerable range
  `7.0.0 - 11.0.7`. The patched line starts at `11.0.8`.
- **Downgrade `jest` to `30.4.2`, the version npm marks as the fix.** Measured:
  eighteen advisories left, because a second advisory flags `jest` in
  `30.0.0-alpha.1 - 30.4.2`. Every version of that line is flagged by one advisory or
  the other, and a downgrade would also give up the fixes `30.5.2` carries for a
  number that does not move.
- **Accept the eighteen and keep the gate at `high`.** Rejected: the tree is fixable
  with two pins and no behavior change. Accepting an advisory is the answer for one
  that cannot be cleared, not for one that can, and a threshold set above the severity
  of what is actually reported is how a green job becomes evidence of nothing.
- **Pin the two families and leave the threshold at `high`.** Rejected: the pins are
  what make a `moderate` threshold satisfiable today, and without the threshold the
  next moderate advisory lands silently, which is exactly what happened to these
  eighteen.
- **Add `.github/dependabot.yml` with ignore rules for the two families.** Out of
  scope: it configures how updates are scheduled and grouped, it does not clear the
  tree, and it is a repository policy decision of its own.

## Consequences

- The development tree resolves `glob` 15 and `minimatch` 11 for every consumer,
  including jest's own test discovery. The suite passes, but a future jest release
  that expects `glob` 10 would surface as a resolution conflict rather than as a test
  failure. The floor assertions name the versions, so the conflict is visible in the
  diff that causes it.
- The `audit` job now fails on a moderate advisory this project cannot clear with a
  pin. When that happens the answer is a pin to the patched line, or an issue that
  accepts the advisory with its reasoning. It is not lowering the threshold back to
  `high`, which would return the job to passing over what it reports.
- Removing either override, or landing a lockfile below the pinned floor, turns a test
  red rather than a release green.
- `overrides` applies to the whole tree, so the pins are only safe because both
  packages are development-only. `npm ls glob minimatch --omit=dev` is empty, and
  `test/unit/dependency-policy.test.ts` fails if either ever reaches the five runtime
  dependencies.
- Risk accepted: a patched line reached through an override is not a version range the
  maintainers of the parent package tested against. The suite is the evidence that
  this tree still works, and it runs on every pull request and every push to `main`.

What this decision does not do: it does not touch `release.yml` or any trusted
publisher entry, it does not add `.github/dependabot.yml`, and it does not change the
runtime dependency set.
