# Beam sweep analysis — 2026-12-22

## Scope and provenance

- Repository: `pawaado/pawaado-satei`
- PR: #40, `experiment/stateful-forecast-v9`
- PR head inspected: `85947319c9bd9e49af22343393837f912a19afb5`
- Latest matching push workflow run: `50625716028` (Experimental beam sweep, run #165; completed successfully).
- Related-file integrity run: `50625716019` (completed successfully).
- Pull-request-event lookup for this SHA returned an empty list; push-event lookup returned the two runs above. Do not interpret the empty PR-event result as a passing PR check.
- AGENTS.md and README.md were read on the experiment branch. The current main README includes a 2026-12-14 data update not present in the branch README; no gameplay data files were changed in this analysis.

## Verified test status

- Experimental beam sweep run #165: all returned jobs completed successfully (including the long random-priest job and winner-trace/sweep jobs).
- Integrity run #1958: `node scripts/check-integrity.cjs`, changed-file cache propagation, and `node --test tests/*.test.cjs` all succeeded.
- Regression suite: 258 tests passed, 0 failed.
- This is a successful execution of the sweep and integrity workflow, not proof that all explored routes are globally optimal.

## Concrete finding: random-priest-1

Artifact `beam-sweep-result.json` from the random-priest-1 long job was downloaded and inspected.

| Method | Score | Time |
|---|---:|---:|
| fixed7600 | 5686.97 | 59.201 s |
| factor-4 | 5635.19 | 69.255 s |
| lean-rescue-100 | 5635.19 | 40.905 s |
| conflict-resforecast-singlehp-lean-rescue-100 | 5635.19 | 47.980 s |
| h20-conflict-phase6-resforecast-singlehp-lean-rescue-100 | 5693.17 | 69.125 s |
| multi2-conflict-phase6-resforecast-singlehp-lean-rescue-100 | **5703.71** | 150.602 s |
| multi4-conflict-phase6-resforecast-singlehp-lean-rescue-100 | **5703.71** | 248.198 s |

The multi2 variant exceeded fixed7600 by 16.74 appraisal points in this case. Multi4 found no further gain over multi2 and cost substantially more time. This is a promising single-case result only; it is not sufficient to adopt the method.

## Root-cause evidence

- In the comparison trace for the conflict/resistance/HP rescue path, the target route at reference rank 7837 was generated and present in the expanded pool, but its predicted score was 5350.41, score rank 2016, below the diversity selector's cutoff 5525.21. It was therefore not retained in the selected 100.
- A later stage also records the parent as not retained. This points to ranking/diversity selection loss after candidate generation, not a missing legal candidate.
- Increasing the candidate scan range alone does not solve this: the wide variant still uses a 100-state selection budget and does not recover the target.
- Multi-state retention appears to preserve useful alternative resource-allocation trajectories; in this case it finds a better final route. The identical multi2/multi4 final score suggests diminishing returns beyond two retained trajectories.

## Decision

- Do not replace the fixed7600 baseline globally yet.
- Do not merge to main or publish.
- Keep the multi2 approach as an experimental candidate only.
- Preserve mandatory exclusivity correction, resistance handling, HP-dependent candidate handling, legal acquisition constraints, and the existing appraisal calculation.

## Next experiment

1. Re-run the same multi2 vs fixed7600 comparison across all 15 baseline cases and the added skew/resistance/HP/seed cases under identical budgets.
2. Record exact score, five experience-point costs, selected abilities, time, node counts, and whether the prior best route was generated, ranked, and retained at every stage.
3. Add targeted tests for selector retention: a route that is generated but ranked below the score cutoff must be retained when it is a verified incumbent or a distinct resource-allocation trajectory, without weakening legality or exclusivity checks.
4. Compare multi2 with multi4 and an adaptive two-state selector. Prefer multi2 if it preserves all baseline scores and gives the best time/accuracy trade-off.
5. Repeat any claimed final improvement three times and report the median. Do not adopt any change that loses appraisal on any regression case.
