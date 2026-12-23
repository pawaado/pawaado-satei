# Multi-state forecast analysis — 2026-12-24

## Provenance

- Repository: `pawaado/pawaado-satei`
- PR: #40, branch `experiment/stateful-forecast-v9`
- Inspected PR head: `c2ecd2f59c8b94d7d5790fdb78ec9439c5d9d300`
- Latest `push` Experimental beam sweep: run #166, ID `50964372417`, completed successfully.
- Related-file integrity: run ID `50964372354` (#1959), completed successfully.
- The `pull_request` event lookup returned no runs for this head; this is not counted as a passing PR-event check.
- Experimental sweep uploaded 61 per-case artifacts and 6 winner-trace artifacts. This confirms successful execution, not global optimality.

## Run #166: random-priest-1

Artifact `beam-sweep-random-priest-1` was downloaded and parsed. The case is僧侶, base stats `[87,55,100,72,80,76]`, resources `[1630,1950,1250,1810,1740]`.

| Method | Appraisal | Time |
|---|---:|---:|
| fixed7600 | 5686.97 | 88.806 s |
| factor-4 | 5635.19 | 113.233 s |
| lean-rescue-100 | 5635.19 | 60.796 s |
| conflict/resforecast/singleHP/lean-rescue | 5635.19 | 73.490 s |
| h20 + conflict/phase6/resforecast/singleHP/lean-rescue | 5693.17 | 102.251 s |
| multi2 + conflict/phase6/resforecast/singleHP/lean-rescue | **5703.71** | 233.486 s |
| multi4 + conflict/phase6/resforecast/singleHP/lean-rescue | **5703.71** | 358.250 s |

The multi2 path is +16.74 appraisal points over fixed7600 and +10.54 over the 20-step forecast. Multi4 returns the identical appraisal and identical resource spend/build as multi2, while taking 124.764 s longer in this run. Therefore multi4 has no demonstrated benefit here.

Multi2 cost: `[1622,1947,1226,1780,1740]`; remaining: `[8,3,24,30,0]`.
Fixed7600 cost: `[1569,1900,1238,1804,1740]`; remaining: `[61,50,12,6,0]`.

The selected multi2 build differs materially: it obtains `力学の理解` and keeps `無心の構え`, then spends more efficiently across resistance-independent basic increments and additional special skills. This is evidence that retaining alternative first-action continuations changes the resource-allocation trajectory, not merely the rollout horizon.

## Diagnosis and limits

- The earlier single-state forecast remains materially below the fixed7600 incumbent in this case.
- Multi2 improves this one case, but the current script only enables multi2/multi4 diagnostics for six priest-focused scenarios (`random-priest-1`, three life variants, `max-priest`, `max-priest-high-new`). It has not been evaluated across the full 61-case matrix.
- The multi2 wrapper branches over the top two immediate legal forecast actions and evaluates a single-state continuation from each child. It is not a full multi-state beam search and must not be described as one.
- Mandatory exclusion, legal action regeneration, HP-dependent candidate handling, and resistance correction remain in the tested conflict/phase6/resforecast/singleHP path.
- The trace comparison shows that the reference route can be generated and its parent retained, while its projected rank and selection treatment still matter. The next audit must distinguish generation, scoring, sampling, diversity selection, and final beam retention. Increasing scan range alone is not sufficient evidence of recovery.

## Decision

- Keep multi2 as an experimental candidate only. Do not replace fixed7600 globally.
- Do not adopt multi4: no score gain over multi2 in the measured case, with a substantial runtime penalty.
- No production worker, data, or public main changes are authorized or made by this analysis.
- No claim of exact optimality is made.

## Next experiment

1. Extend multi2/multi4 comparison to all 15 original regression cases first, then the broad job/skill/constraint/resistance/HP/seed matrix in prioritized batches. Keep identical inputs and budgets across methods.
2. Add an adaptive multi2 variant that selects its second seed by resource-spend signature / candidate-category diversity rather than simply taking the next highest immediate forecast gain. Preserve the current multi2 as a control.
3. For every method record score, exact build, five resource costs and remainders, legal candidate actions, runtime, node count, and incumbent generation/rank/selection/retention at every step.
4. Add small-state exhaustive oracles before interpreting a better forecast score as an accurate upper bound.
5. Run `node scripts/check-integrity.cjs` and `node --test tests/*.test.cjs`; verify Worker patch startup and the related-file cache/version references.
6. Require no regression against the best known score on every case. Any speed claim within 5% requires three-run medians. Keep all work on this experiment branch; never merge to `main` or publish without explicit user approval.
