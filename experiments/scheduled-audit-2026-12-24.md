# Scheduled audit — 2026-12-24 01:32 JST

## Repository state
- PR #40 remains open and draft: https://github.com/pawaado/pawaado-satei/pull/40
- Experiment branch: `experiment/stateful-forecast-v9`
- Audited experiment head: `c2ecd2f59c8b94d7d5790fdb78ec9439c5d9d300` (confirmed by run #166 artifact provenance)
- Current main SHA from compare endpoint: `ed13dd596b3d3ef266629e1c74e362846cfcdc68`
- Compare status: diverged; experiment is 193 commits ahead and 14 behind main (merge base `388df3a54de6da6e431d38377dbfcc7ed60085a3`).
- Main README contains the 2026-12-14 Gaia Impulse data update; experiment README does not. No merge/rebase was attempted because it could silently mix current data changes into the search experiment.

## Current workflow audit
For head `c2ecd2f...`:
- push: Related-file integrity run #1959 / ID `50964372354`, success.
- push: Experimental beam sweep run #166 / ID `50964372417`, success.
- pull_request: no matching run returned.
- workflow_dispatch: no matching run returned.
- The sweep workflow has a 61-case matrix, max-parallel 8, 45-minute job timeout; winner traces use max-parallel 3 and 90-minute timeout.
- All listed jobs in run #166 completed successfully. The run produced 61 sweep artifacts and 6 winner-trace artifacts.
- The workflow's pull_request trigger is path-filtered to `scripts/beam-sweep.cjs` and `.github/workflows/beam-sweep.yml`; absence of a PR run is not a pass.

## Multi-start scope correction
The current `scripts/beam-sweep.cjs` enables multi2/multi4 diagnostics only for six priest-focused IDs:
`random-priest-1`, `gap-priest-life-80`, `gap-priest-life-90`, `gap-priest-life-100`, `max-priest`, `max-priest-high-new`.
Thus the 61-case sweep does NOT mean multi2 was compared on all 61 cases. The only inspected concrete multi2 win remains random-priest-1:
- fixed7600 5686.97
- multi2 5703.71 (+16.74)
- multi4 5703.71 (no score gain; +124.764 s vs multi2 in run #166)
Multi2 remains experimental only; no global non-regression evidence exists.

## Required next steps
1. Reconcile the 14-commit main lag deliberately. First inspect the 14 main-only commits and identify data/worker changes relevant to exact scoring; do not blindly merge or rebase.
2. Extend multi2 and adaptive-diversity multi2 to the full original 15 regression cases, then all remaining matrix cases. Preserve fixed7600 and current multi2 controls.
3. Keep exclusion correction, legal candidate regeneration, HP candidates, resistance math, and lower/upper skill dependencies unchanged.
4. Add an exact small-state oracle and compare candidate generation, legality, exclusion, costs, and appraisal separately.
5. Record per-case exact build, five costs/remainders, score, nodes, time, and incumbent generation/rank/selection/retention.
6. Do not change production Worker or merge/publish until every case is non-regressing and the required tests pass.

## Execution limitation
This scheduled audit could read GitHub files, compare refs, and inspect Actions metadata, but did not have a repository checkout/runtime or a workflow-dispatch action available. Therefore no local Node tests, Worker execution, new sweep, or source-code change is claimed in this audit.
