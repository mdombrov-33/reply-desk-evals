# E02 — Guardrail and Model Cascade

## Objective

Evaluate whether escalating rejected drafts to a stronger model improves factual grounding sufficiently to justify additional cost and latency.

## Configuration

- Baseline: V2 drafter
- Cheap model: Claude Haiku 5.5
- Escalation model: Claude Opus 5.5
- Evaluator: Frozen J3
- Cohort: 30 fresh synthetic messages
- Maximum generation attempts: 2

## Results

| Metric          | Baseline | Cascade |
| --------------- | -------: | ------: |
| Model calls     |       30 |      70 |
| Average latency |   3.50 s |  7.30 s |
| Input tokens    |   67,694 | 784,483 |
| Output tokens   |   17,252 |  28,494 |
| Total tokens    |   84,946 | 812,977 |

- Escalation rate: 16.67%
- Deferral rate: 0%
- Coverage: 100%
- Judge share of cascade input tokens: 89.90%

## Qualitative Analysis

LLM-assisted review of the five escalated cases identified two likely meaningful grounding improvements, two probably unnecessary escalations and one ambiguous improvement.

Several accepted drafts continued to exhibit grounding or contextual problems.

The judge also applied professional-scope restrictions inconsistently across initial and replacement drafts.

## Limitations

- Small synthetic cohort.
- Weak judge calibration.
- No independent human validation.
- No complete strong-model-only comparison.
- Accepted judge verdicts are not independent evidence of cascade quality.
- Token consumption is measured, but actual billed costs are not verified.

## Decision

Retain the cascade as an experimental implementation.

Do not enable it in the default drafting workflow. The observed quality improvement does not establish sufficient benefit to justify the increased token consumption and latency.
