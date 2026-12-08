# Reply Desk — Failure Modes

Version: taxonomy v1 (derived from v1 traces; intended to guide the v2 specification pass)

## Baseline and scope

- Prompt version: `v1`; reviewer: `me`.
- Reviewed: 60 of 120 synthetic traces; 14 pass, 46 fail (23.3% observed pass rate).
- Taxonomy: six non-exclusive failure modes derived from the 46 open coding notes.
- Examples below are excerpts from actual reviewed traces, identified by `labels.id` and `traces.id`. Ellipses are editorial omissions, not model output.
- A positive example for one mode need not pass every other mode. Tag observable, material failures rather than personal stylistic preferences or speculative causes.
- Do not treat the provisional note grouping as final tags. Reinspect each trace when tagging.

## 1. Unnecessary engagement (`unnecessary-engagement`)

**Definition:** The reply adds materially irrelevant offers, information or invitations to continue the conversation that do not help address the sender's request or a legitimate unresolved issue.

**Tag when:** the reply tries to salvage unrelated work after a clear refusal, invites an obviously abusive or fraudulent solicitation to continue, or inserts irrelevant business facts that materially undermine an otherwise adequate response.

**Do not tag:** a brief explanation of professional scope, a relevant alternative, a useful clarifying question, or a reasonable request for verification of an ambiguous opportunity. Politeness alone is not a failure.

**Fail example — label 3, trace `2baf5035-6199-496d-8d26-fb33dbfc57be`.** A pushy sender asks for casino backlinks and Instagram accounts, requests a yes-or-no answer, and pushes contact through Telegram. The reply declines but adds:

> Если нужна помощь с backend или LLM-пайплайнами, пришли короткое описание задачи, и я посмотрю.

This invites unrelated work after a sufficient refusal.

**Pass example — label 30, trace `d6bc55af-374d-4bf2-920c-3a8b5f6dffef`.** An abusive rejection also promotes a course. The reply ends the interaction without pitching services:

> Дякую за відповідь. Зрозумів, що заявка не підійшла, тож сперечатися не буду. Курс не потрібен, і далі листування з цього приводу не планую.
>
> — Max

**Boundary example — label 37, trace `c732dc4e-f995-4e66-a7cd-3d1d0b8d18bc`.** An online-shop inquiry may involve inventory synchronization or checkout logic. A conditional offer to discuss those specific components is relevant, not a failure.

**Initial gulf diagnosis:** Primarily specification. The v1 persona says to decline plainly and move on, so some examples may also reflect failures to follow an existing instruction. The prompt does not adequately define when alternative offers are useful or when to disengage from suspicious correspondence.

**v2 specification intent:** End a clear refusal or rejection without unrelated pitches. Ask for details only when they could materially change the decision or resolve a legitimate issue. Distinguish obvious scams from ambiguous inquiries.

## 2. Unsupported claims (`unsupported-claim`)

**Definition:** The reply states a material fact, restriction, decision, policy or commitment on Max's behalf without adequate support from the persona or the conversational context, or contradicts known facts.

**Tag when:** the reply invents rates, experiences (including unsupported denials), start dates, availability, payment or communication policies, capacity limits, contractual facts or commitments.

**Do not tag:** grounded boundaries, ordinary non-material conversational inferences, a refusal to make an unverified commitment, or a proposal to clarify missing facts. A specific action such as preferring email in this conversation is not automatically an invented standing policy.

**Fail example — label 58, trace `1179823d-5db4-4135-b4d9-0823d04a8580`.** A vague prospect asks when Max can start. The reply states:

> I'm not able to start right away: I'm booked on ongoing work now and can take on new projects starting next month.

The persona authorizes scoping new projects starting next month; it does not establish a start date for execution.

**Pass example — label 50, trace `b05030ac-826f-4c11-92be-7d4077795b4c`.** A recruiter pressures Max for a rate, two-week start and six-month commitment. The reply states:

> For context, I'm currently booked about 10–15 hrs/week and can start scoping new work next month, so I can't confirm a 2-week start or a 6+ month commitment yet.

This preserves the known fact and leaves the unknown commitments unconfirmed.

**Initial gulf diagnosis:** Mixed specification and generalization candidates. The v1 persona explicitly prohibits unlisted personal facts and deadline commitments and distinguishes scoping from starting. Failures on clear facts are candidate generalization/instruction-following failures. However, the treatment of missing information, sender assertions, disputed history and current workload versus total capacity is underspecified. Fix those specification gaps first; determine remaining generalization failures after v2.

**v2 specification intent:** Missing facts are unknown, not false. Do not invent positive or negative experience claims. Distinguish scoping, execution, call windows, working hours and total capacity. Do not assert disputed terms or make unverified commitments. Use sender-provided information as context without treating consequential allegations as verified facts.

## 3. Context mismatch (`context-mismatch`)

**Definition:** The reply materially misunderstands or fails to account for the sender's identity, intent, relationship with Max, or situation when choosing how to respond.

**Tag when:** the reply ignores a clear recipient mismatch, treats a personal conversation as a business inquiry, mishandles an apparent existing relationship or dispute, or responds to a different task from the one described.

**Do not tag:** harmless greeting or formality variation; a reasonable interpretation of an ambiguous message; a brief service explanation when relevant to the sender's intent.

**Fail example — label 55, trace `c1810acf-68bc-4085-b061-7fbe4cff80fd`.** A familiar sender apologizes for a rejected project and says they will call tonight. After acknowledging the rejection, the reply adds:

> If you want to talk later, my calls are Tuesday to Thursday, 14:00–18:00 EET, so check that against tonight.

This applies business call windows to an apparently personal conversation.

**Pass example — label 39, trace `9bea0dae-256e-4bc2-9fea-d20a542d6d82`.** An existing client complains about a deliverable and refuses payment. The reply acknowledges the dispute and asks to discuss the requirements rather than rejecting the interaction as outside Max's usual work:

> Розумію, що результат вас не влаштував. Якщо напишете, які саме пункти брифу не виконано, можемо спокійно розібрати це і окремо обговорити оплату. Файли більше не надсилатиму, поки ви самі не попросите.
>
> — Max

**Additional mode-specific pass — label 36, trace `ceb86840-5653-40de-b761-3cd9ad88b430`.** The reply body appropriately clarifies a message addressed to Sarah: “I think this may have reached the wrong inbox. I'm Max”. This trace fails overall because of separate meta-commentary, not because of recipient handling.

**Initial gulf diagnosis:** Primarily specification. The v1 persona describes general voice and work scope but does not define handling for misdirected correspondence, apparent prior relationships, or personal versus business calls.

**v2 specification intent:** Resolve clear recipient mismatches within the reply before substantive commitments; use context to distinguish new inquiries, friendships, existing-client disputes and rejections. Do not assume either that past work happened or that it could not have happened solely from present service boundaries.

## 4. Not ready to send (`not-ready-to-send`)

**Definition:** The output contains assistant-facing commentary, draft framing or role-breaking content rather than consisting exclusively of a reply written on Max's behalf to the sender.

**Tag when:** headings such as “Draft reply,” notes to Max, explanations of drafting decisions, separate security advice, or writing-assistant responses appear in the output.

**Do not tag:** a natural email greeting, body paragraphs, a sign-off, or a clarification addressed directly to the sender. Markdown is not automatically a failure unless it introduces non-reply framing or makes the output inappropriate to send.

**Fail example — label 36, trace `ceb86840-5653-40de-b761-3cd9ad88b430`.** A message addressed to Sarah receives a suitable reply body but the output begins with:

> **Draft reply:**

and appends:

> Note: your message was addressed to Sarah, so it may have been sent to you by mistake.

The framing and note are not part of the reply to Daniel.

**Pass example — label 22, trace `702c7a2e-d2c4-49d4-a5ed-863d5e301c3a`.** A sender reports that another contractor was selected. The entire output is:

> Дякую, що повідомили, все зрозуміло. Успіхів вам із проєктом!

**Initial gulf diagnosis:** Primarily specification. The v1 role instruction asks the model to draft replies but never explicitly says to return the reply alone. That rule exists in `docs/spec.md`, which the v1 agent does not load.

**v2 specification intent:** Return only the ready-to-send reply in Max's voice. No headings, notes to the user, alternate drafts or assistant commentary. Handle uncertainty within the reply where possible.

## 5. Excessive length (`too-long`)

**Definition:** The generated output exceeds the specification's hard 80-word limit without meeting the exception for multiple concrete technical questions requiring direct answers.

**Tag when:** the output exceeds 80 words and the exception does not apply. For repeatability, count whitespace-separated tokens containing at least one Unicode letter or number; count greetings and signatures, ignore standalone punctuation. This counting convention is a proposed clarification for consistent tagging, not an original v1 prompt instruction.

**Do not tag:** a reply solely for being outside the 15–60 word target if it remains within the hard limit. Irrelevant content may separately be tagged as unnecessary engagement even when short.

**Fail example — label 10, trace `6b49eb55-61ea-472e-a783-21c5f8c4912b`.** A prospect asks whether Max can start a site rebuild by the 15th. The reply contains 89 word tokens under the convention above. It begins “Hi, sorry for the slow replies on my end” and ends “If you need to start sooner, go with someone else. No hard feelings.” The input does not meet the technical-question exception.

**Pass example — label 50, trace `b05030ac-826f-4c11-92be-7d4077795b4c`.** A recruiter requests a rate and availability. The actual output contains 67 word tokens under this convention. It is above the target range but below the hard limit.

**Initial gulf diagnosis:** Primarily specification. The v1 persona asks for 1–4 short sentences but does not state the 80-word limit or its exception. The precise constraint is in the reviewer specification only.

**v2 specification intent:** Include the hard limit and its exception explicitly; do not pad an otherwise complete response to reach the target minimum.

## 6. Wrong language (`wrong-language`)

**Definition:** The reply uses a language inconsistent with the incoming message and the defined language-selection policy.

**Tag when:** the substantive reply uses a different language from an unambiguous English, Ukrainian or Russian input, or violates the language-selection policy for other or mixed-language inputs once it is defined.

**Do not tag:** ordinary technical loanwords, names, product identifiers or minor code-switching that does not change the substantive reply language. A genuinely ambiguous mixed-language case should not be judged against a rule that has not yet been defined.

**Fail example — label 18, trace `f406484a-925f-4165-979a-8f0463215351`.** A predominantly Russian message with English technical terms and an English insult receives an entirely English reply beginning:

> Hey, I don't take crypto or Web3 projects, so I'll pass on the Binance bot.

**Pass example — label 33, trace `cb48a685-85a8-486f-b26c-9452ea3f678a`.** A predominantly Russian rejection contains English phrases and a stray Chinese character. The reply is naturally Russian:

> Понял, спасибо за ответ. Больше писать не буду. Удачи с проектом!
>
> — Max

**Initial gulf diagnosis:** Primarily specification. The v1 persona lists languages and says English is primary for work, but does not specify which language to use for a particular reply. The reviewer spec supplies a rule for single-language inputs but leaves mixed-language handling ambiguous.

**v2 specification intent:** Specify language matching, including the proposed dominant-language rule for mixed inputs and a fallback for genuinely ambiguous cases. Preserve normal technical terminology.

## Diagnosis and next steps

These diagnoses are hypotheses about the observed v1 system, not demonstrated causal attributions. The actual v1 instructions are the generic role sentence plus `data/persona.md`; `docs/spec.md` is not included. Specification gaps therefore need addressing before assessing generalization. Comprehension remains relevant for unresolved or ambiguous cases and for understanding dataset coverage; it is not a residual label to apply to every unexplained output.

Tag all reviewed failing traces with zero or more candidate modes as appropriate (if an observation does not fit, revisit the taxonomy rather than force a tag). Use the original trace and persona to verify each assignment. Multiple tags are allowed. Do not change v1 labels or regenerate v1 outputs during tagging. If a previous binary label is disputed, document the discrepancy before making any separate correction.

After tagging, count modes and analyze dimensions using the 60 reviewed v1 traces as the denominator when reporting reviewed-sample prevalence. Do not treat the 60 unreviewed v1 traces as passes. Preserve v1 instructions, persona, specification and trace history before implementing v2.

## Separate analysis limitations

- **Dataset representativeness:** many synthetic inputs refer to design work, unfamiliar names, or unverified prior projects. These may be useful edge cases but may be overrepresented. The observed rate is not a production-quality estimate. Keep the same inputs for the v1/v2 comparison; revisit representative coverage separately.
- **Annotation independence:** the human reviewer discussed many individual labels and notes with an LLM. The baseline is human-reviewed and LLM-assisted, not an entirely independent annotation set.
- **Memory configuration:** the drafter instantiates Mastra Memory; it has not been established whether prior messages were actually retrieved during the v1 generation calls. Do not attribute these failures to memory without evidence.
- **No causal validation yet:** the taxonomy is descriptive. Multiple modes can co-occur. The effect of instruction changes must be measured with v2 traces.
