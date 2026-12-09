# Milestone 6 — Unsupported Claim Evaluation

## Objective

Develop and calibrate an LLM judge for detecting unsupported claims in generated replies.

## Methodology

- Criterion: unsupported-claim
- Rubric: R1
- Drafter: V2
- Selected judge: J3
- Human annotation: single annotator with LLM-assisted adjudication
- Training set: 8 examples
- Development set: 25 examples
- Held-out test set: 27 examples
- Fresh target cohort: 60 synthetic inputs

## Judge Calibration

| Metric                   | Result |
| ------------------------ | -----: |
| Adjudicated Dev accuracy | 96.00% |
| Test accuracy            | 74.07% |
| Test TPR                 | 84.21% |
| Test TNR                 | 50.00% |
| True positives           |     16 |
| True negatives           |      4 |
| False positives          |      4 |
| False negatives          |      3 |

## Target Evaluation

| Metric                       |      Result |
| ---------------------------- | ----------: |
| Target traces                |          60 |
| Judge passes                 |          53 |
| Judge failures               |           7 |
| Observed pass rate           |      88.33% |
| Unclipped corrected estimate |     112.05% |
| Clipped corrected estimate   |     100.00% |
| Bootstrap iterations         |       2,000 |
| Invalid bootstrap samples    |         133 |
| Invalid bootstrap rate       |       6.65% |
| Confidence interval          | Unavailable |

## Limitations

- Small calibration dataset, particularly the failure class.
- No independent human annotation agreement study.
- Annotation inconsistencies discovered during judge development.
- Potential overfitting to the development dataset.
- Calibration transfer to the target population is not established.
- Synthetic inputs do not represent a measured production distribution.

## Conclusion

The judge development and statistical estimation pipeline is operational.

However, the current judge is insufficiently reliable for autonomous quality decisions. The corrected estimate exceeds the probability boundary, and bootstrap instability prevents reporting a confidence interval under the predefined safeguards.

The observed pass rate is retained as an exploratory measurement rather than a verified estimate of factual-grounding quality.

Future experiments should retain human review and treat automated judge results as supporting evidence.
