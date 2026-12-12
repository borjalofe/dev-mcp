# Issue 39: a security review workflow that holds no publish authority

Session trace for https://github.com/borjalofe/dev-mcp/issues/39. The issue body is the
specification; this file records execution only, and it stops before `## Log`.

## Specs

- **S1** From the issue's acceptance: `.github/workflows/security-review.yml` exists,
  declares `on: pull_request`, `on: push` to `main` and a `schedule`, and every job
  reaches `npm audit` or the dependency review action "without any permission beyond
  `contents: read`".
- **S2** From the issue's acceptance: "`npm test` is green and the new test fails if the
  workflow gains `id-token: write`, `pull_request_target`, a token secret or an unpinned
  action. Each of those is a separate failing case, not one bundled assertion."
- **S3** From the issue's acceptance: "On `main`, both jobs run green and the `audit` job
  reports the current lockfile state: either no advisories, or the exact advisories found
  and their resolution recorded on this issue."
- **S4** From the issue's acceptance: "A pull request that adds a dependency with a
  high-severity advisory fails the `audit` job. Proven against a scratch copy of the
  repository, never committed as a fixture."
- **S5** From the issue's acceptance: "The release path is untouched: `release.yml` keeps
  its current checksum, `npm view @borjalofe/dev-mcp dist-tags` is unchanged by this work,
  and npmjs still shows exactly one trusted publisher entry, `release.yml`."
- **S6** From the issue's exclusions: "No `id-token: write`, no `NPM_TOKEN`, no `secrets.*`
  reference, and no trusted publisher entry in npmjs for this filename"; no
  `pull_request_target` and no write token on the pull-request job; CodeQL, making the
  check required on `main` and creating issues from findings are all out of scope.
- **S7** From the issue's scope: a `concurrency` group so a scheduled run does not pile up
  behind a push run, Node read from `.nvmrc`, actions pinned to full commit SHAs, and one
  paragraph in the README `Quality evidence` section naming the workflow, its triggers and
  what it refuses.

## Tasks

- **T1** (S1, S6, S7) `.github/workflows/security-review.yml`: top-level `permissions:
  contents: read`, an `audit` job on `pull_request`, `push` to `main` and a daily `schedule`,
  and a `dependency-review` job confined to `pull_request`. Commit recorded in L4.
- **T2** (S2) `test/unit/security-workflow.test.ts`: one failing case per refusal, plus the
  trigger block and the action pins. Commit recorded in L4.
- **T3** (S7) README `Quality evidence`: the workflow paragraph, and the suite and test
  totals the table states. Commit recorded in L4.
- **T4** (S3, S4, S5) Evidence on the issue: audit output, the scratch-copy refusal, the
  `release.yml` checksum, the dist-tags and the trusted publisher entry count.

## Log

- **L1** (user, verbatim): "continúa con #39"
- **L2** (decision): the `audit` job keeps `npm ci` exactly as the issue names it, even
  though `npm audit` reads the lockfile alone. A second `npm ci` on a pull request grants
  nothing that `ci.yml`'s `verify` job does not already grant on every pull request, and it
  also proves the lockfile installs.
- **L3** (decision): `actions/dependency-review-action` is pinned to
  `bbc44d14a204704ccc493733616cd1e93a0321ec` (`v5.0.1`), the newest major, whose documented
  usage needs `contents: read` and nothing else unless it comments on the pull request. It
  is the one action this repository uses that `ci.yml` does not, so the pin is by name and
  the two shared actions keep the commits `ci.yml` already pins.
- **L4** (evidence, T1-T3): T1, T2 and T3 land in this commit together: the workflow,
  its test and the README paragraph describe one behavior, so splitting them would leave
  a commit whose test does not exist yet or a test whose subject does not.
- **L5** (evidence, S2): the suite is green at 16 suites and 200 tests. Each refusal was
  then verified by mutating the workflow in place and running only this file, restoring it
  after each run: `id-token: write` fails 3 cases, a `pull-requests: write` permission 1,
  `pull_request_target` 2, an `NPM_TOKEN: ${{ secrets.NPM_TOKEN }}` env 1, an unpinned
  `@v5` reference 1, a checkout commit that differs from `ci.yml` 1, an added `npm publish`
  step 1, `cancel-in-progress: false` 1, and a dropped schedule (replaced by
  `workflow_dispatch`) 2. No mutation left the suite green.
- **L6** (evidence, S3): `npm audit --audit-level=high` on this lockfile exits 0. It reports
  18 moderate advisories and no high or critical one: `glob <= 14.0.5`
  (GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g) and `minimatch 7.0.0 -
  11.0.7` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4), both under jest, whose fix needs
  `jest@30.4.2`, a breaking change. The gate therefore passes on `main` today, and the
  moderates stay visible in the job log rather than blocking a pull request.
- **L7** (evidence, S4): a scratch copy of the manifest and the lockfile in `mktemp -d`,
  with `lodash@4.17.15` added through `npm install --package-lock-only`, reports 19
  vulnerabilities (18 moderate, 1 high) and exits 1. Nothing about that copy is committed.
- **L8** (evidence, S5): `sha256sum .github/workflows/release.yml` is
  `4c83cb38ea57fa79456c20c0f18e1a1ef28dfed079b1b70b806ba0cb39a2aa26`, the same value as
  `git show main:.github/workflows/release.yml`. `npm view @borjalofe/dev-mcp dist-tags`
  still reads `{ latest: '0.1.0' }`, unchanged by this work. The trusted publisher entry
  count is a npmjs page, so on this machine it needs the human: no CLI reads it.
