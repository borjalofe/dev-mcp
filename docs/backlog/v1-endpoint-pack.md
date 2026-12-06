# v1 endpoint pack backlog draft

Status: DRAFT. Nothing is published. There is no manifest, no digest and no tracker object: the repository shows 0 issues, 0 milestones and 0 branches. This file is a reviewable skeleton, not a publication request.

Source of truth for scope: `docs/proposals/v1-endpoint-pack.md`. An issue that contradicts it is wrong and the document wins.

## Preflight, blocking and ordered

Tracker writes cannot happen before these. Each needs its own authorization.

1. Initial commit on `main`. The repository has no commits, so no default branch exists.
2. Push to `origin`. Human decision, creates the default branch.
3. Host protection on the default branch: required pull request, required status check, no force push. Verified read-only, never tested by pushing to the protected branch.
4. Milestones created on the host. They are **outside** the controlled publisher: it creates issues only (`kind` other than `issue` is refused) and binds them to a numeric milestone id. This is therefore an unguarded host write that needs its own authorization, and it must happen before the manifest if issues are to carry a milestone.
5. Labels created on the host: `epic` at minimum. The publisher passes labels through and creates none, and the gate does not cover label creation, so a missing label fails the issue write at creation time. Same unguarded category as milestones.
6. Manifest, digest and approval block: `decision: "approved"`, matching `repository`, and `draft_digest` equal to the SHA-256 of the manifest without its approval block. Rehearsed with `--dry-run`, then published with `python3 ~/.agents/skills/plan-backlog/scripts/publish_issues.py --manifest <manifest.json> --receipts <receipts.json>`. The publisher already exists as a skill asset; nothing is written for it here.
7. Once the first issue number exists, change the trace declaration from `tracker: none` to `tracker: issue`.

## Milestones

| Milestone | Goal | Exit criterion |
| --- | --- | --- |
| M1 Generator core | A document in, a project out | `init` emits a project whose `npm test` and `tsc --noEmit` are green |
| M2 Endpoint generation | The four v1 patterns emitted and refused correctly | Every pattern has an e2e test against the in-memory adapter |
| M3 Public release | The package is installable and honest | `npx @borjalofe/dev-mcp` works from the registry and the README demo matches reality |

## Epics

Epics are issues labelled `epic` with sub-issues; GitHub has no native epic object. One epic per concern, no overlap.

| Epic | Concern | Milestone |
| --- | --- | --- |
| E1 Contract as input | The document is validated before anything is generated | M1 |
| E2 Scaffolding | `init` and its template set | M1 |
| E3 Endpoint emission | `add endpoint`, its emitters and its refusals | M2 |
| E4 MCP surface | The two operations as MCP tools over one shared core | M3 |
| E5 Release engineering | Docs, ADRs, CI, publishing | M3 |

## Issues

One issue equals one branch `issue/<n>-<slug>`, one pull request, one Conventional Commit work unit. No issue depends on work it does not name.

### M1 / E1

**1. Package skeleton with the pinned dependency matrix**
Scope: `package.json`, `tsconfig` strict, jest with unit and e2e projects, `bin` entry, MIT, `@borjalofe/dev-mcp`. Excluded: any generator logic. Acceptance: `npm ci` resolves, `tsc --noEmit` passes on an empty tree, `npm test` runs zero suites without failing on `passWithNoTests`. Evidence: the two command outputs.

**2. Contract loader, validator and semantic checks**
Scope: load `v1-endpoint.schema.json`, validate against it, then run the section 7 semantic checks, with one actionable message per violation. Excluded: emission. Acceptance: the shipped example passes; the 15 structural and 8 semantic mutations of `/tmp/validate_v1.py` are ported to unit tests and each one is rejected with its expected message. Evidence: test names mapped to violations.

### M1 / E2

**3. `init` with the project template set and a golden test**
Scope: PlopJS generator plus Handlebars templates for the tree in section 4, version guard, health, error filter, REST container, README banner. Excluded: endpoints, database, Docker. Acceptance: `init` into an empty directory produces a project where `tsc --noEmit`, `npm test` and `npm run build` are green; a golden test pins the emitted tree byte for byte. Refusals: non-empty destination, existing `package.json`.

### M2 / E3

**4. Module marker insertion and the refusal paths**
Scope: insert providers and controllers between `// dev-mcp:providers:start|end`, abort with the exact expected markers when absent, refuse to overwrite a file this tool did not generate. Excluded: emitters. Acceptance: one test per refusal, each proving no partial write was left behind; a second endpoint on the same module patches once and stays idempotent. This is the riskiest issue in the backlog: it edits files the human owns.

**5. `individual-query` emitter**
**6. `field-update` emitter**
**7. `resource-create` emitter**
**8. `collection-query` emitter**

Each of 5 to 8: controller, DTO with Zod validation, use case against the repository port, in-memory adapter, error mapping, OpenAPI decorators, e2e test. Acceptance per pattern is the `stories` of the example document for that pattern, with the version header rule proven: missing header gives 400 and leaves stored data unchanged. Evidence: e2e output plus the generated file list.

**9. `--print` dry run**
Scope: render the resolved file list and every write or modification without touching disk. Acceptance: output for the example is stable and matches the files a real run then creates.

### M3 / E4

**10. The two operations as MCP tools**
Scope: one core module used by both the CLI and the MCP server, stdio transport, tool schemas mirroring the CLI options. Excluded: any HTTP transport, any state. Acceptance: an MCP client call produces the same result as the CLI, proven by a test that runs both against the same document.

### M3 / E5

**11. README and the two ADRs**
Scope: README with the three-command demo and an explicit statement that nothing persists; ADR-0001 contract-as-input, ADR-0002 marker-based module patching with the AST alternative and why it was rejected. Acceptance: the demo in the README was executed as written, not paraphrased.

**12. CI and release workflow**
Scope: GitHub Actions running `tsc --noEmit` and tests on Node 22, tag and package version match, OIDC trusted publishing. Excluded: any local tag or push. Acceptance: a green run on the default branch, and a published `0.1.0` only under explicit human authorization.

## Not in this backlog

Deferred to v2 and deliberately absent here: CRUD resource generation, relations and generated SQL, soft delete, Siren, import and export, the wider query grammar, Prisma, PostgreSQL, migrations, Docker, Compose, the Git action pack, the authoring shorthand resolver. Filing them now would recreate the scope this backlog exists to avoid.

## Next step

Prune or reorder this skeleton. Then the manifest can be written and its digest printed with `--print-digest`: publication needs the exact object, not the intent.

The tooling is not a blocker. `publish_issues.py` lives at `~/.agents/skills/plan-backlog/scripts/publish_issues.py` and is invoked by absolute path; the gate refuses every direct issue-creation route. What remains is authorization, a default branch and milestones.
