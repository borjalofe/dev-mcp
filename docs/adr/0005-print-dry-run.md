# ADR core.005 - a dry run is the run's own preparation, reported instead of applied

- Status: accepted
- Date: 2026-12-09
- Work unit: issue 14

## Context

`add endpoint --print` has to answer one question: what would this document do to
this project? The answer is not a file list. A run refuses when the directory is
not a project `init` created, when a file under a planned path belongs to another
endpoint, when the module was not written by this tool, or when the project serves
a different API version; it skips a file whose content already matches; it inserts
only the codes the status map does not hold; and it patches three regions, one of
them after the others because an entry without its file would leave a project that
does not compile.

The first implementation of `--print` rendered the view and printed the template
plan. It named nine files and three regions, promised them unconditionally, and
never refused. A document that the following run would reject was reported as a
successful plan, which is worse than no dry run: it makes the author trust a
promise the tool does not keep.

Two things can disagree: the plan and the run. Every real dry run defect is one of
them drifting - a file the report named and the run skipped, a line the report
showed and the writer did not insert, a refusal the run made and the report did
not.

## Decision

**One preparation, two consumers.** `prepareEndpoint` decides everything: it
refuses, renders every planned file into memory, compares each one with the disk,
computes the pending edits for each patch target, and returns an `EndpointPlan`
holding the writes with their bytes, the patches with their edits, and the files
that already match. `runAddEndpoint` applies that plan; `printEndpointPlan`
formats it. There is no path from a document to a write that does not pass through
`prepareEndpoint`, so a refusal or a skip cannot exist in one consumer and not the
other.

**The patch detail comes from the insertion itself.** `insertBetweenAllMarkers`
now delegates to `applyRegionEdits`, which also returns the edits the text did not
already hold. The dry run prints those, so the lines it shows are the lines
`patchModuleRegions` writes, on the same text, in the same order. Reimplementing
"what would this insert" beside the writer is the drift this ADR exists to prevent.

**The report speaks the run's language.** Three verbs, `written`, `patched` and
`unchanged`, and the same `path` spelling. A reader can put the dry run and the run
side by side and check that every line corresponds; a second vocabulary would need
a translation step, and the translation is where the promise stops matching.

**A plan is not a promise about the future, it is the run's decision now.** The
plan is computed from the current disk and discarded. Between the dry run and the
run the project can change, and the run decides again on what it finds; the
`--print` answer describes the project it read, which is why the second dry run
after a real run answers `0 files to write, 0 patches`.

**Only `add endpoint` gets `--print`.** `init` writes a fixed template set into a
directory it requires to be empty, and its own conflict policy is the whole answer;
a dry run there would be the file list of a constant.

## Alternatives rejected

**A separate dry-run implementation.** Smallest diff, and the only one that
guarantees the report never breaks the writer. It also guarantees the two drift,
because the refusals, the compare step and the pending-code filter would live in
two places and every future rule would have to be written twice.

**Report the rendered bytes, or a unified diff.** Both make the output a document
review instead of a plan review: nine files of a few KB each, for a reader who
asked which files change. The inserted lines already carry every decision that is
not mechanical, and `--dir` names the project, which is enough to open the file.

**Trust the plan in the run** (compute once, then apply without rechecking). It
would make the reported plan exactly what happens. It would also mean a plan
written to disk, or held across an interactive pause, and a run that overwrites a
file another process created in between. The run keeps deciding for itself.

## Consequences

`src/endpoint/run.ts` is split by the write boundary: `prepareEndpoint` returns
`EndpointPlan`, `applyEndpointPlan` carries it out, and `runAddEndpoint` is the two
in sequence. Nothing about a real run changed: the emitted tree for `init` plus the
four patterns is byte-identical to the previous commit, which the differential
check pins.

`applyRegionEdits` is exported from `src/module/markers.ts` beside
`insertBetweenAllMarkers`, which is now its caller. `RegionEdit` gained no new
field, so the writer's contract is unchanged.

A new refusal to guard is one rule in one function: `prepareEndpoint` is the only
place that decides, and a test that emits a plan gets the refusal for free.

The cost is memory: a plan holds the rendered text of every planned file (tens of
KB) instead of streaming each file to disk. Handlebars already rendered into memory
before this change; the plan only keeps the result one step longer.
