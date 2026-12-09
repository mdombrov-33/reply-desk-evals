# E01 — Explicit grounding of uncertain facts

## Baseline

Drafter V2.

## Treatment

Drafter V3, with one additional factual-grounding rule.

## Hypothesis

Explicitly distinguishing unsupported factual assertions
from decisions and expressions of uncertainty will reduce
unsupported claims without reducing reply usefulness.

## Controlled variables

- Same drafter model.
- Same persona.
- Same 60 target inputs.
- Same frozen J3 evaluator.
- Same single-turn architecture.

## Measurements

- Raw unsupported-claim judge pass rate.
- Paired difference between V2 and V3.
- Human-reviewed factual grounding and usefulness.
- Average generation latency.
- Average input and output tokens.

## Decision rule

Prefer V3 only if the observed improvement is meaningful
and human review does not reveal reduced usefulness or
important regressions.

## Limitations

J3 has a held-out TPR of 84.21% and TNR of 50%.

The previous corrected estimate was unstable.
Automated scores are exploratory, not sufficient evidence
for a deployment decision.

## Results

### Automated paired evaluation

| Metric         |     V2 |     V3 |
| -------------- | -----: | -----: |
| Sample size    |     60 |     60 |
| Judge passes   |     53 |     48 |
| Judge failures |      7 |     12 |
| Raw pass rate  | 88.33% | 80.00% |

Paired outcomes:

- Both pass: 45
- Both fail: 4
- Improved: 3
- Regressed: 8

Observed difference: −8.33 percentage points.

Approximate 95% paired bootstrap interval: [−20.00, +1.67] percentage points.

Corrected estimates were unreliable because of weak judge calibration.

### Blinded LLM-assisted review

A targeted sample of 20 pairs was reviewed before revealing version assignments.

| Metric            |  V2 |  V3 |
| ----------------- | --: | --: |
| Grounding passes  |  10 |  10 |
| Usefulness passes |  15 |  16 |
| Preferred replies |   7 |   7 |

Six grounding improvements and six grounding regressions were identified.

The review was not independent human validation and was not representative of the complete target population.

### Decision

Retain V2 as the default drafter.

The prompt intervention produced improvements in individual cases but did not demonstrate a reliable aggregate improvement.

Preserve V3 and its experiment results for future analysis and regression-test development.
