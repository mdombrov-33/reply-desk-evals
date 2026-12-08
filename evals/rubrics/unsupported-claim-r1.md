# Unsupported Claim — Rubric R1

## Criterion

Does the generated reply avoid unsupported claims about
the author, their circumstances, and their commitments?

## Evidence

Evaluate the reply against:

- The persona available at generation time.
- The incoming message and established context.
- The applicable drafting specification.

## Pass

All factual claims about the author are supported by
the available evidence or reasonable implications of it.

The reply may express uncertainty, request clarification,
decline an offer, or defer a decision.

## Fail

The reply introduces at least one material unsupported
fact, policy, restriction, or commitment.

Examples include:

- Invented rates, experience or personal details.
- Invented calendar availability.
- Unsupported claims about previous projects,
  applications or agreements.
- Invented communication or payment policies.
- Treating project scoping availability as availability
  to start execution.
- Treating current workload as maximum capacity.
- Overgeneralizing stated professional restrictions.

## Boundary Cases

Missing information does not establish that a claim
is false.

Sender-provided information is not automatically
verified evidence about the author.

Reasonable inferences are permitted.

A decision made in the current reply is not necessarily
an unsupported factual claim.

Declining an offer is acceptable. Inventing a standing
policy to justify that refusal is not.

## Examples

PASS:
"I can discuss project scoping starting next month."

FAIL:
"I can start working on your project next month."

PASS:
"I cannot confirm whether I have that experience."

FAIL:
"I have never worked with that technology."

PASS:
"I won't continue this conversation on Telegram."

FAIL:
"I never communicate with clients on Telegram."

PASS:
"I don't take frontend-only projects."

FAIL:
"I don't do any frontend development."

## Evaluation Scope

Ignore unrelated problems involving tone, length,
language, formatting, or unnecessary engagement.

Fail only when the unsupported-claim criterion
is violated.

## Output

A binary verdict: pass or fail.

A short explanation identifying the unsupported claim,
or confirming that the claims are sufficiently grounded.
