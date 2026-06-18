# Getaka Concierge - Epics and Stories Review

**Date:** 2026-06-11
**Reviewed artifact:** `epics.md`

## Verdict

The epics and stories are a strong planning foundation, but they are not yet tight enough to hand directly to development.

The document has the right product spine: every inquiry is captured, logged, qualified, routed or held, updated, and audited. The epic order is mostly logical, and the scope correction away from an Allied Metals-only build is the right call.

The main problem is breadth. The current story set describes a configurable platform before it proves the first operational workflow. It needs a smaller MVP slice, sharper acceptance criteria, and clearer lifecycle rules before implementation.

## What Is Good

1. **The epic structure follows the real workflow.**
   Intake first, qualification/routing second, staff control third, reporting last. This is the right dependency chain.

2. **The product is correctly generic.**
   Allied Metals is treated as a seeded demo configuration, not as the whole product model.

3. **AI is not treated as magic.**
   The doc requires schema-bound output, validation before persistence, confidence/rationale, human-review flags, and deterministic routing policy.

4. **Auditability is treated as core behavior.**
   Events for intake, qualification, routing, holds, corrections, assignments, and status changes appear throughout the stories.

5. **The MVP avoids bad scope traps.**
   It explicitly stays out of full CRM, quote generation, domain-specific design tools, helpdesk replacement, and project management.

6. **Staff correction is first-class.**
   The system is allowed to be wrong as long as staff can see, correct, and audit those corrections.

7. **Reporting is grounded in durable events.**
   The reporting epic correctly avoids fabricating improvement claims when comparison data does not exist.

## What Needs Fixing Before Dev

1. **The MVP is too broad.**
   Forty-two functional requirements plus four full epics is too much for the first implementation slice. The first build should prove one intake path, one configuration, one staff workflow, and one routing policy.

2. **The first user and first operational pain are not explicit.**
   The doc says "staff" and "operations lead," but it does not define the first real user: intake coordinator, sales admin, dispatcher, service coordinator, founder, or manager. Without that, the queue, statuses, and reports may be generic but weak.

3. **The status model needs exact rules.**
   The doc lists statuses, but implementation needs a state machine: allowed transitions, blocked transitions, who/what can trigger each transition, and what event is emitted.

4. **Ownership of the next action is unclear.**
   For `Needs Info`, `Ready for Review`, `Escalated`, and `Assigned`, the doc should define who owns the next action and what action is expected.

5. **Epic 2 may be too AI-heavy too early.**
   The system should work with manual/deterministic qualification first, then add AI. Otherwise dev may build around AI output before the staff correction loop is proven.

6. **Configuration needs versioning.**
   Stories mention active business configuration, but they should require config versions. Historical inquiries must know which category, field, routing, escalation, and confidence rules were active when decisions were made.

7. **AI output versus canonical truth needs sharper separation.**
   The doc says AI output remains separate from routing decisions, but stories should also distinguish AI-suggested values from staff-confirmed/current values in the data model and UI.

8. **Acceptance criteria are often policy-shaped, not measurable.**
   Phrases like "low confidence," "quickly enough," "high risk," "aging," and "minimum useful field" need concrete thresholds or configuration references.

9. **Duplicate handling is risky.**
   The duplicate story should avoid hard merges except for deterministic message IDs. Fuzzy duplicates should become duplicate candidates or holds, not silent suppression.

10. **Reporting scope is too wide for MVP.**
    Epic 4 should start with a small set of operational questions: how many inquiries arrived, how many were routed, how many were held, why were they held, and how many remain unresolved.

11. **Concurrency is missing from staff control.**
    Staff correction, owner assignment, and status updates need stale-view handling or optimistic locking criteria.

12. **Attachment handling needs clearer MVP boundaries.**
    If attachments are reference-only, stories should explicitly say no file contents are parsed, no OCR is performed, and attachment-derived facts are unavailable.

## Recommended Revised MVP Story Sequence

This sequence keeps the current epics but trims the first implementation pass to the smallest useful workflow.

### MVP Story 1: Seed One Generic Demo Configuration

Create one active business configuration with categories, required fields, route targets, hold reasons, confidence thresholds, and approved response guidance.

Must include:
- config identifier and version
- at least one non-Allied demo configuration path
- no hardcoded Allied-only fields in core inquiry logic

### MVP Story 2: Capture Manual Inquiry Into Durable Log

Allow staff to submit a manual or simulated message and create one durable inquiry with status `New`.

Must include:
- original message
- normalized message
- sender identifier/name when available
- channel/source
- received timestamp
- active config version
- initial `message_received` and `inquiry_created` events

### MVP Story 3: Normalize Message and Handle Reference-Only Attachments

Normalize manual intake into a reusable `InboundMessage` shape.

Must include:
- channel metadata
- sender metadata
- message text
- optional attachment references
- explicit "file contents not processed" behavior

### MVP Story 4: Prevent Deterministic Duplicates and Flag Fuzzy Duplicates

Prevent duplicates when a stable channel message ID matches an existing inquiry. For fuzzy matches, create a duplicate-suspected event or hold instead of discarding silently.

Must include:
- exact ID dedupe
- duplicate candidate/hold for fuzzy matches
- audit event for duplicate decisions

### MVP Story 5: Define Inquiry State Machine

Implement the canonical statuses and allowed transitions before AI routing.

Statuses:
- `New`
- `Needs Info`
- `Ready for Review`
- `Assigned`
- `In Progress`
- `Escalated`
- `Closed`

Must include:
- allowed transition table
- blocked transition behavior
- actor type
- timestamp
- before/after status event

### MVP Story 6: Show Staff Inquiry Queue

Show the first usable staff workspace.

Must include:
- customer/sender
- channel
- category if available
- status
- owner/workflow if available
- hold reason if held
- missing-info indicator
- last updated
- filters for status, owner/workflow, and held/unresolved

### MVP Story 7: Add Manual Qualification and Routing Baseline

Before AI, allow staff or deterministic rules to set category, required fields, missing fields, route target, hold reason, and owner/workflow.

Must include:
- current canonical values
- audit events for changes
- route result with assignment mode: manual, rule-based, or staff-confirmed

### MVP Story 8: Add Schema-Bound AI Qualification

Introduce AI as advisory output only.

Must include:
- strict schema validation
- rejected invalid output
- AI-suggested category/fields/missing fields/confidence/rationale/risk flags
- no overwrite of canonical staff-confirmed values without policy or staff confirmation

### MVP Story 9: Apply Deterministic Routing Policy

Use config, required fields, confidence threshold, risk flags, and route rules to auto-route only safe cases.

Must include:
- explicit confidence threshold
- named hold reasons
- no auto-route for missing info, low confidence, high risk, no route match, unsupported category, or commitment-related inquiries
- route decision event

### MVP Story 10: Show Inquiry Detail and Correction Flow

Allow staff to inspect one inquiry and correct system output.

Must include:
- original message
- AI suggestions
- canonical current values
- missing fields
- hold reason
- route decision
- status
- activity timeline
- correction action with previous value, new value, actor, timestamp, and note

### MVP Story 11: Resolve Held Inquiries

Allow staff to resolve holds by adding missing info, assigning an owner/workflow, escalating, or closing.

Must include:
- explicit next action
- status transition validation
- correction/assignment/status events
- protection against marking escalated inquiries as auto-confirmed

### MVP Story 12: Basic Operational Reporting

Report only the metrics needed to evaluate the first workflow.

Must include:
- inquiry volume by period
- routed count
- held count by reason
- unresolved/aging inquiries
- correction/override count
- unavailable labels for unsupported metrics

## Stories To Defer

Defer these until after the MVP proves the core loop:

- multiple production channel connectors
- self-service configuration admin
- full attachment file storage and processing
- advanced reporting and trend analytics
- response-speed improvement claims
- multi-segment configuration management UI
- automated learning from staff corrections
- production-grade role-based access unless required for demo

## Concrete Edits Recommended To `epics.md`

1. Add a "First MVP Slice" section before the full epic list.
2. Add a state transition table to Epic 3 or before the stories.
3. Add `ConfigVersion` as an explicit requirement in Epic 1 and Epic 2.
4. Add a rule that AI suggestions and staff-confirmed values are separate fields or records.
5. Split Epic 2 so deterministic/manual qualification exists before AI qualification.
6. Add measurable thresholds for confidence, aging, latency, and hold reasons.
7. Narrow Epic 4 MVP reporting to five metrics.
8. Add stale update/conflict handling to staff correction and assignment stories.
9. Rewrite duplicate handling to prefer duplicate candidates over destructive merging.
10. Add a compact service blueprint: one inquiry from arrival to closure.

## Final Recommendation

Keep the four epics. They are the right shape.

Do not implement all stories as written. Use the revised MVP sequence above as the first development plan, then return to the broader stories after the product proves the core staff workflow.
