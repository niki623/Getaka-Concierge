---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.7: Record Qualification and Routing Events

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an operations lead,
I want qualification, route, and hold decisions recorded as durable events,
so that exception handling and reporting can trace the automated workflow.

## Acceptance Criteria

1. Given accepted AI qualification output is persisted through the existing AI enrichment save path, when the durable event store and event-history response are read, then the stored event remains `ai_qualification_validated`, the history item exposes `eventKey: "qualification_completed"`, and the event references primary category, confidence, missing-field status, risk flags, AI qualification result id, actor type, and business configuration version. Do not add a duplicate `qualification_completed` stored event type unless the implementation also adds an explicit migration/backfill strategy and updates all event consumers.
2. Given routing policy automatically assigns an inquiry, when the assignment is saved, then the system records a `route_decided` event and the event includes route target, assignment mode, reason, actor type, source AI result id, policy confidence, policy outcome, and business configuration version.
3. Given routing policy holds an inquiry, when the hold is saved, then the system records a `hold_created` event and the event includes the named hold reason, decision reason, missing fields, actor type, source AI result id, policy outcome, and business configuration version.
4. Given staff, exception handling, or reporting reads an inquiry's activity, when event history is requested, then the response returns `{ events: InquiryEventHistoryItem[] }` as a compact chronological trace of the relevant durable events with stable summary fields and without raw original messages, prompts, raw model responses, connector payloads, attachment contents, or unbounded metadata.
5. Given in-memory and Prisma-backed event repositories are both supported, when qualification/routing events are listed or summarized, then ordering, filtering compatibility, schema validation, and sanitized response shape are consistent across repository backends. Do not add new repository filters or persistence behavior unless the implementation proves they are required for the ACs.
6. Given event persistence fails while saving accepted AI qualification or deterministic routing output, when the save attempt returns an error, then the system does not leave partial AI-result, current-state, route-snapshot, or event-history writes that would make the durable trace disagree with workflow state.
7. Given an AI qualification save or routing-policy attempt is rejected, stale, idempotent, protected, or otherwise no-write, when event history is read afterward, then the history does not invent a successful qualification, route, or hold summary and does not add duplicate durable events.

## Tasks / Subtasks

- [x] Harden the accepted AI qualification event contract. (AC: 1, 4, 6, 7)
  - [x] Keep `ai_qualification_validated` as the persisted event type for accepted AI qualification. Treat the epic's `qualification_completed` wording as the product/history label unless a migration-backed event vocabulary change is explicitly implemented.
  - [x] Add a regression assertion that no stored event has `eventType: "qualification_completed"`; only the event-history `eventKey` may use that label.
  - [x] Verify `buildAiQualificationEvents` in `src/server/ai-enrichment/service.ts` emits bounded metadata for `aiQualificationResultId`, `primaryCategoryKey`, `confidence`, `missingFieldKeys`, `isComplete`, `followUpReady`, `commitmentReady`, `riskFlagKeys`, `suggestedRouteTargetKey`, `aiHumanReviewRequired`, `enforcedHumanReviewRequired`, actor fields, and configuration version.
  - [x] Treat `aiQualificationResultId` as the accepted qualification result id in AI-qualification summaries. Do not rename it to `sourceAiResultId` in the qualification-completed summary; reserve `sourceAiResultId` for downstream guidance/routing events that reference an existing AI result.
  - [x] Prove rejected AI output, stale expected-current saves, and validation failures never produce a `qualification_completed` history item.
  - [x] Add or strengthen tests in `src/server/ai-enrichment/service.test.ts` and `src/server/status-audit/schema.test.ts` proving accepted qualification events contain the AC1 fields and rejected events remain separate as `ai_qualification_rejected`.
  - [x] Do not mutate canonical qualification or route state from the AI qualification event path.
  - [x] Prove accepted AI qualification result persistence and its event write are atomic through the existing `saveResultWithEvents` path; failures must not leave an accepted result without its event or an event without its result.
- [x] Harden deterministic route and hold event contracts. (AC: 2, 3, 4, 6, 7)
  - [x] Verify `buildPolicyEvents` in `src/server/routing/policy.ts` emits `route_decided` for both routed and held policy decisions, and emits `hold_created` when the decision is held with a named hold reason.
  - [x] Ensure `route_decided` metadata includes route target, assignment mode, reason, actor type, source AI result id, AI suggestion, policy decision/outcome, confidence, threshold, blocking/missing/risk/review fields, and configuration version.
  - [x] Ensure `hold_created` metadata includes `holdReasonKey`, decision reason, missing fields, assignment mode, actor type, source AI result id, policy outcome, and configuration version.
  - [x] Preserve no-write paths from Story 2.6: `no_current_ai_result`, unsupported category, closed inquiry, escalated inquiry lock, manual/staff route protection, stale inquiry status, and idempotent rerun must not append new `route_decided` or `hold_created` rows.
  - [x] Add or strengthen tests in `src/server/routing/policy.test.ts`, `tests/api/inquiry-routing-policy-route.test.ts`, and `src/server/status-audit/schema.test.ts`.
  - [x] Preserve Story 2.6 idempotency: repeated policy calls for the same current result/config/canonical state must not duplicate route/hold event proof, and the event-history API must return the same route/hold event count before and after the rerun.
  - [x] Prove route snapshot, inquiry status, and route/hold/status event writes remain atomic through `QualificationRepository.saveSnapshotWithEvents`; failures must not leave a route snapshot without its trace events or trace events without the saved route snapshot.
- [x] Add a status-audit event history summarization boundary. (AC: 1, 2, 3, 4, 5, 7)
  - [x] Add a focused helper under `src/server/status-audit`, recommended file `history.ts`, and export it from `src/server/status-audit/index.ts`.
  - [x] The helper should read `InquiryEventRepository.list({ inquiryId })` and return stable, compact history items in ascending chronological order. Reuse repository ordering: `occurredAt`, then `createdAt`, then event id for same-timestamp ties. Do not sort differently in the API route.
  - [x] Keep the naming bridge in this helper: `eventType` is the persisted vocabulary, and `eventKey` is the product/reporting label.
  - [x] Implement summary mapping as an explicit handled-event switch/map. New or unhandled event types must be omitted from the public history until they have a bounded summary builder and tests; never fall through to raw metadata.
  - [x] Use the same ordering contract as `InquiryEventRepository.list`: `occurredAt` ascending, then `createdAt` ascending, then event id ascending. Normalize dates to ISO strings in the public response.
  - [x] Recommended item shape:

    ```ts
    type InquiryEventSummaryValue =
      | string
      | number
      | boolean
      | null
      | string[]
      | Array<Record<string, string>>;

    type InquiryEventHistoryItem = {
      id: string;
      eventType: InquiryEventType;
      eventKey: string;
      source: InboundMessageSource;
      occurredAt: string;
      actorType: InquiryEventActorType;
      actorId: string | null;
      businessConfigVersionId: string | null;
      businessConfigKey: string | null;
      businessConfigVersion: string | null;
      summary: Record<string, InquiryEventSummaryValue>;
    };
    ```

  - [x] Use `eventKey: "qualification_completed"` for accepted AI qualification history items while preserving `eventType: "ai_qualification_validated"`. `eventKey` is a summary/API label only; do not persist it as a new event type or confuse it with routing metadata `policyEventKey`.
  - [x] Include `route_decided`, `hold_created`, `status_changed`, `manual_qualification_saved`, `ai_qualification_validated`, `ai_qualification_rejected`, foundational intake events, and duplicate events only after each event type has an explicit bounded mapper. It is acceptable to leave lower-value foundational events out of the first API response if including them would weaken the no-raw-data guarantee.
  - [x] Do not return raw `metadata` directly from the summarizer or API. Pick explicit fields by event type, and assert the serialized JSON has no top-level or nested property named `metadata`.
  - [x] Treat top-level event columns (`eventType`, `source`, `actorType`, `actorId`, `businessConfigVersionId`, `businessConfigKey`, `businessConfigVersion`, `occurredAt`, `createdAt`, and `id`) as the summary source of truth for shared fields, ordering, and display timestamps. Metadata fields may support event-specific summaries, but should not override top-level event identity.
  - [x] Do not reconstruct history from current AI results, canonical qualification snapshots, or routing state. The helper must summarize durable event rows already written for the inquiry, including multiple accepted qualification attempts if multiple events exist.
- [x] Add a thin event-history proof API. (AC: 4, 5, 7)
  - [x] Add `GET /api/inquiries/[inquiryId]/events` in `src/app/api/inquiries/[inquiryId]/events/route.ts`.
  - [x] Keep the route handler thin: load/validate the inquiry id, call the status-audit history helper, and return `{ events: InquiryEventHistoryItem[] }`.
  - [x] Return `404` for an unknown inquiry by checking `InquiryRepository.findById` before listing events. Follow the existing API error style, for example `{ error: "Inquiry not found." }`, rather than introducing a new error envelope.
  - [x] Return `200` with `{ events: [] }` for a known inquiry with no listed events.
  - [x] If the local route helper validates route params, return `400` for an empty or malformed `inquiryId`; otherwise keep behavior consistent with nearby proof routes and document the chosen behavior in tests.
  - [x] Return only events scoped to the requested inquiry id. Do not include orphaned rows, null-inquiry rows, or records attached to other inquiries.
  - [x] Keep the response compact and deterministic; do not expose full inquiry records, full AI result records, full route snapshots, or raw event metadata.
  - [x] Quote bracketed route paths in shell commands, for example `'src/app/api/inquiries/[inquiryId]/events/route.ts'`.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6, 7)
  - [x] Add `src/server/status-audit/history.test.ts` for summary mapping, ordering, bounded fields, unknown/unhandled event safety, and no raw metadata leakage.
  - [x] Add `tests/api/inquiry-events-route.test.ts` proving an inquiry with accepted AI qualification plus auto-route returns qualification-completed and route-decided summaries.
  - [x] Add a held-policy API test proving `hold_created` appears with the named hold reason and missing fields.
  - [x] Add a rejection path test proving `ai_qualification_rejected` remains visible as a rejection event and does not masquerade as qualification completed.
  - [x] Add an idempotent policy rerun test proving the event-history item count for the policy decision does not grow after an unchanged rerun.
  - [x] Add a no-event test proving protected, stale, or input-required attempts do not change the returned successful qualification/route/hold event count.
  - [x] Add a raw-data leakage assertion that response JSON does not contain `metadata`, original message text, prompt text, raw model response text, connector payloads, or attachment contents.
  - [x] Add failure-injection tests proving AI qualification and deterministic routing do not create partial event/history writes when atomic save paths fail.
  - [x] Add same-timestamp ordering coverage proving summaries sort by top-level `occurredAt`, then `createdAt`, then event id.
  - [x] Add a manual-qualification summary leakage test proving raw `previousValue` and `newValue` are not echoed directly from `changes`.
  - [x] Add repository tests only if `ListInquiryEventsFilter` or repository behavior changes.
  - [x] Add conditional Prisma tests behind `TEST_DATABASE_URL` only if repository filtering, ordering, or schema persistence changes.
  - [x] Final verification command: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. Run `npm run test:e2e` only if visible UI changes are added.

### Review Findings

- [x] [Review][Patch] Add a history-level inquiry scope guard for event rows [src/server/status-audit/history.ts:79]
- [x] [Review][Patch] Reject stale route writes when the current AI result changes before save [src/server/routing/policy.ts:272]
- [x] [Review][Patch] Prove AI event rollback with a non-empty event payload [src/server/ai-enrichment/repository.test.ts:149]
- [x] [Review][Patch] Prove routing atomic failure leaves no route or policy event history [src/server/routing/policy.test.ts:672]
- [x] [Review][Patch] Require rejected AI event history to reference the persisted AI qualification result [src/server/status-audit/schema.ts:264]
- [x] [Review][Defer] Add staff access controls before exposing the event-history proof API [src/app/api/inquiries/[inquiryId]/events/route.ts:11] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Epic 2 is in progress in `_bmad-output/implementation-artifacts/sprint-status.yaml`; Stories 2.1 through 2.6 are done.
- Story 2.6 intentionally deferred the full Story 2.7 event suite after adding only route/hold/status proof metadata required for deterministic routing.
- Current git `HEAD` during story creation is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`). The working tree contains Epic 2 files that are the effective local baseline; do not revert unrelated dirty work.
- No `project-context.md` exists in this checkout. Use planning artifacts, implementation artifacts, and live source files as project context.

### Existing Event Vocabulary

- `src/server/status-audit/schema.ts` currently defines these event types: `message_received`, `inquiry_created`, `duplicate_detected`, `duplicate_suspected`, `manual_qualification_saved`, `route_decided`, `hold_created`, `status_changed`, `ai_qualification_validated`, and `ai_qualification_rejected`.
- The epics file names `qualification_completed`, but the current bounded vocabulary already stores successful AI qualification as `ai_qualification_validated`. Prefer a history/display mapping over a second stored event type.
- Event metadata schemas are strict. Any new summary field derived from metadata should be backed by schema tests rather than loose `Record<string, unknown>` assumptions.
- `InquiryEvent` is already durable in Prisma with indexes on `[inquiryId, occurredAt]`, `[eventType, occurredAt]`, `[source, occurredAt]`, and `[businessConfigKey, businessConfigVersion]`. No migration is expected unless the implementation changes stored fields or repository filters.
- History summaries should use top-level event columns for shared identity and ordering. This matters because producer metadata may carry its own `occurredAt`, actor, source, or config fields for validation/audit proof, while the durable row is the canonical event identity used by repository ordering and future reporting.

### Stored Event Type vs History Event Key Contract

- `eventType` must remain the durable audit vocabulary stored in `InquiryEvent`.
- `eventKey` is the compact product/reporting key returned by the event-history summary layer, not a persisted event type and not the same concept as routing metadata `policyEventKey`.
- For accepted AI qualification, return `eventType: "ai_qualification_validated"` and `eventKey: "qualification_completed"` in the same history item.
- For rejected AI qualification, return `eventType: "ai_qualification_rejected"` and `eventKey: "qualification_rejected"`; do not emit a qualification-completed history item for rejected output.
- Keep this mapping in one status-audit history helper so API routes, future UI, and reporting do not each reinterpret event names.

### Field Naming Contract

- `aiQualificationResultId` identifies the AI qualification result created by the AI-enrichment save path.
- `sourceAiResultId` identifies an already-existing AI qualification result used by downstream guidance, routing, or hold events.
- `businessConfigVersionId` is the durable configuration-version record id. `businessConfigKey` and `businessConfigVersion` are the stable business config identity exposed in summaries.
- Existing routing metadata may include `configVersion`; summaries should prefer the top-level `businessConfigVersion` field and avoid exposing duplicate version aliases unless a test proves the alias is required.
- When actor fields are present both at the event row and inside metadata, summaries should prefer the event row values and tests should prove row/metadata disagreement does not leak inconsistent actor data.

### No-Event And Duplicate Rules

- Accepted AI qualification creates one `ai_qualification_validated` history item for the saved result. Rejected AI qualification creates `ai_qualification_rejected`, and optional `status_changed`, but never `qualification_completed`.
- `AiQualificationExpectedCurrentMismatchError` and its service-level conflict mapping must leave event history unchanged.
- Routing no-write outcomes (`no_current_ai_result`, `routing_input_required`, `manual_route_protected`, closed inquiry, escalated inquiry locked, stale inquiry status, and unchanged idempotent reruns) must not append `route_decided`, `hold_created`, or `status_changed`.
- Idempotent policy reruns may return `outcome: "already_decided"` from the policy API, but event history must remain a trace of durable writes rather than a log of read-only attempts.
- Event summaries should be deterministic for same-timestamp fixtures by relying on repository order and preserving that order in the API response.

### Previous Story Intelligence To Preserve

- `src/server/ai-enrichment` owns reviewable AI suggestion history. `InquiryAiQualificationResult` is not canonical route truth.
- `src/server/qualification` owns canonical qualification and route snapshots. Story 2.7 should not add another route store.
- `src/server/routing` owns deterministic policy decisions and already persists route/hold/status events atomically through `QualificationRepository.saveSnapshotWithEvents`.
- `validateAndSaveAiQualificationOutput` already persists AI result plus event atomically through `AiQualificationRepository.saveResultWithEvents`.
- Story 2.6 hardened current-result semantics, protected manual/staff route authority, idempotent policy reruns, closed/escalated guards, and route/hold/status event metadata. Do not weaken those gates to make event tests easier.
- Existing proof-route patterns return compact summaries and accept narrowly validated payloads. Story 2.7 should follow that pattern for event history.
- Event history is a trace of durable rows, not a projection of the latest current state. A later current AI result or route snapshot must not erase earlier accepted/rejected qualification, route, hold, or status events from the inquiry history response.

### Current Files To Read Before Editing

- `src/server/status-audit/schema.ts`
  - Current state: strict event vocabulary and metadata schemas for intake, duplicate, manual qualification, AI qualification, route, hold, and status events.
  - This story changes: possibly add derived summary types or minor metadata hardening; avoid changing persisted event names unless migration-backed.
  - Preserve: strict validation and no raw customer/model data in event metadata.
- `src/server/status-audit/repository.ts`
  - Current state: in-memory and Prisma `createMany`, `list`, stable ordering, filter support, and defensive cloning.
  - This story changes: likely none unless adding filters; use it from a summarization helper.
  - Preserve: in-memory/Prisma parity.
- `src/server/status-audit/types.ts` and `src/server/status-audit/index.ts`
  - Current state: repository/type exports.
  - This story changes: export any new history helper/types.
- `src/server/status-audit/schema.test.ts` and `src/server/status-audit/repository.test.ts`
  - Current state: event vocabulary/schema and repository ordering/filter tests.
  - This story changes: add event contract and summary support tests.
- `src/server/ai-enrichment/service.ts`
  - Current state: validates AI output, builds `ai_qualification_validated` or `ai_qualification_rejected`, optionally emits `status_changed`, and saves atomically.
  - This story changes: likely tests only unless a required AC1 metadata field is missing.
  - Preserve: no canonical qualification/route mutation from AI persistence.
- `src/server/ai-enrichment/service.test.ts`
  - Current state: proves valid AI suggestions persist without canonical mutation and invalid output emits rejection/status events.
  - This story changes: assert the accepted-event metadata required by AC1.
- `src/server/routing/policy.ts`
  - Current state: applies deterministic route/hold policy, emits `route_decided`, optional `hold_created`, optional `status_changed`, and preserves idempotency.
  - This story changes: likely tests only unless a required AC2/AC3 metadata field is missing.
  - Preserve: current-result gate, staff authority, no duplicate policy events.
- `src/server/routing/policy.test.ts`
  - Current state: broad policy coverage including event proof and atomic rollback.
  - This story changes: add route/hold event metadata assertions for reporting trace readiness.
- `src/app/api/inquiries/[inquiryId]/routing-policy/route.ts`
  - Current state: compact policy proof route and status mapping.
  - This story changes: none expected; use as style reference for event-history API.
- `src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts`
  - Current state: proof route for saving/current AI qualification.
  - This story changes: none expected; event-history API tests can use it or call services directly.
- `tests/api/inquiry-ai-qualification-route.test.ts` and `tests/api/inquiry-routing-policy-route.test.ts`
  - Current state: proof-route tests for AI qualification and routing policy.
  - This story changes: add or mirror scenarios in `tests/api/inquiry-events-route.test.ts`.
- `prisma/schema.prisma`
  - Current state: `InquiryEvent` already supports durable event rows and indexes.
  - This story changes: none expected.

### Recommended New Files

- `src/server/status-audit/history.ts`
- `src/server/status-audit/history.test.ts`
- `src/app/api/inquiries/[inquiryId]/events/route.ts`
- `tests/api/inquiry-events-route.test.ts`

### Event History Summary Guidance

Use explicit summary builders by event type. Recommended summary fields:

| Event type | Recommended `eventKey` | Required summary fields |
| --- | --- | --- |
| `ai_qualification_validated` | `qualification_completed` | `aiQualificationResultId`, `primaryCategoryKey`, `confidence`, `missingFieldKeys`, `isComplete`, `followUpReady`, `commitmentReady`, `riskFlagKeys`, `suggestedRouteTargetKey`, `aiHumanReviewRequired`, `enforcedHumanReviewRequired` |
| `ai_qualification_rejected` | `qualification_rejected` | `aiQualificationResultId`, `failureReason`, `staffReviewStatusSelected`, `issueSummaries` trimmed to bounded path/message pairs |
| `route_decided` | `route_decided` | `decision`, `routeTargetKey`, `assignmentMode`, `reason`, `sourceAiResultId`, `policyOutcome`, `policyConfidence`, `aiConfidence`, `policyDecision`, `policyRouteTargetKey`, `aiSuggestedRouteTargetKey` |
| `hold_created` | `hold_created` | `holdReasonKey`, `reason`, `missingFieldKeys`, `assignmentMode`, `sourceAiResultId`, `policyOutcome`, `requiredFieldOutcome`, `blockingRiskOutcome` |
| `status_changed` | `status_changed` | `fromStatus`, `toStatus`, `reason`, `accepted` |
| `manual_qualification_saved` | `manual_qualification_saved` | bounded `changes` summaries only; include `field`, optional `fieldKey`, and presence/category indicators, not raw `previousValue` or `newValue` |

If foundational intake and duplicate events are included, summarize only the already-bounded metadata such as channel, attachment count/types, sender identifier/name presence booleans, duplicate disposition, match type, reason, and config version. Do not include original message text, normalized message hashes, connector payloads, attachment contents, raw channel ids, or raw `channelMessageId` values.

Every summary item should include top-level `source`, `actorType`, `actorId`, business configuration fields, and ISO `occurredAt` derived from the event record. Shared fields in metadata are validation proof, not the source of truth for display/order.

For `manual_qualification_saved`, prefer field-level change descriptors such as field key/name, changed/not changed, and value kind. Do not copy raw `previousValue` or `newValue` into event history responses unless a future story explicitly defines a bounded redaction contract.

Recommended API response:

```ts
type InquiryEventHistoryResponse = {
  events: InquiryEventHistoryItem[];
};
```

Error responses should follow existing proof-route style:

```ts
{ error: "Inquiry not found." }
```

Do not introduce a second nested error contract unless the surrounding API style is intentionally changed in a separate story.

### Scope Boundaries

- Do not build Epic 3 inquiry detail UI, correction UI, owner reassignment, status editor, or activity timeline screen in this story.
- Do not build Epic 4 reporting calculations, charts, aggregates, exports, or metric cards.
- Do not add broad auth/RBAC work. Existing proof-route auth concerns are tracked separately in deferred work.
- Do not add OpenAI calls, prompt changes, background queues, retries, streaming, model selection, or AI generation work.
- Do not backfill historical local/test events unless a migration-backed event type change is introduced.
- Do not return raw event metadata from API responses.
- Do not upgrade dependencies.

### Latest Technical Notes

- Current installed versions from `npm ls --depth=0` on 2026-06-21: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, TypeScript `5.9.3`, ESLint `9.39.4`.
- npm metadata checked on 2026-06-21: Next `16.2.9`, React `19.2.7`, Prisma `7.8.0`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, TypeScript `6.0.3`, ESLint `10.5.0`.
- Prisma `7.8.0`, TypeScript `6.0.3`, and ESLint `10.5.0` are major-version upgrades relative to the repo. Do not upgrade them for this story.
- Use the existing Next App Router, Zod, Prisma, Vitest, and conditional Prisma-test patterns.

### Testing Requirements

- Use in-memory repositories for fast service and API tests.
- Seed real configuration values through `seedBusinessConfigurations`; do not use invalid shortcut configs for event-history scenarios.
- Keep tests deterministic: stable event order, stable event keys, stable summary field order where object equality matters, and no time-sensitive assertions beyond ISO format/order.
- Add conditional Prisma tests only behind `TEST_DATABASE_URL` if repository or schema persistence changes.
- Run `npm run test:e2e` only if visible UI changes are added; no UI is expected for this story.

### Required Test Evidence

Before moving the story to review, the implementation must show evidence for:

- Accepted AI qualification writes an `ai_qualification_validated` event whose summary maps to `qualification_completed` and includes category, confidence, missing-field status, risk flags, actor type, AI qualification result id, and config version.
- Invalid AI output writes `ai_qualification_rejected` and optional `status_changed` events, not `qualification_completed`.
- Safe auto-route writes one `route_decided` event with route target, assignment mode, reason, actor type, policy confidence, source AI result id, policy outcome, and config version.
- Held policy writes `route_decided` plus `hold_created`, and the hold summary includes a named hold reason.
- Event-history API returns compact chronological history for accepted-route and held-route paths.
- Event-history API returns `404` for unknown inquiry.
- Event-history API returns `200` with an empty array for a known inquiry with no listed events.
- Summaries do not expose raw original messages, prompts, raw model responses, full metadata blobs, connector payloads, or attachment contents.
- Stored successful AI qualification events do not use `eventType: "qualification_completed"`; only the history summary `eventKey` uses that product label.
- Re-running routing policy for an unchanged current AI result does not add duplicate policy history items.
- Summary shared fields come from top-level event columns, including `source`, actor, config, and `occurredAt`.
- AI qualification and deterministic routing failure-injection tests prove no partial event/state writes remain after a failed atomic save.
- Rejected, stale, protected, unsupported, and no-write paths do not invent success summaries.
- In-memory repository ordering and summary behavior are covered; Prisma coverage is added only if persistence behavior changes.

### Acceptance Test Matrix

| Case | Setup | Expected result |
| --- | --- | --- |
| Accepted qualification | Create inquiry, persist accepted AI qualification | Event history includes `eventType: "ai_qualification_validated"`, `eventKey: "qualification_completed"`, category, confidence, missing status, risk flags, AI qualification result id, actor type, config version. |
| Rejected qualification | Create inquiry, persist invalid AI output | Event history includes `qualification_rejected`; no qualification-completed item is emitted for the rejected result. |
| Auto-route | Accepted current AI result with complete fields, no risk, high confidence, configured route | Event history includes `route_decided` with route target `service_operations`, `assignmentMode: "rule_based"`, reason, actor type, policy confidence, source AI result id, config version. |
| Hold for missing fields | Accepted current AI result with missing required fields | Event history includes `route_decided` and `hold_created`; hold summary includes `holdReasonKey: "missing_required_fields"` and missing fields. |
| Hold for low confidence | Accepted current AI result below auto-route threshold | Event history includes `hold_created` with `holdReasonKey: "low_confidence"` and no confirmed route summary. |
| Idempotent policy rerun | Run routing policy twice for same current result and unchanged canonical state | Second run does not add duplicate route/hold summary events. |
| Atomic AI event failure | Force event persistence failure during accepted AI qualification save | No accepted AI result or qualification-completed history item is left behind. |
| Atomic routing event failure | Force event persistence failure during route snapshot save | No route snapshot/status mutation or route/hold history item is left behind. |
| Same-timestamp ordering | Create multiple inquiry events with identical `occurredAt` and different `createdAt`/ids | Event history order follows top-level `occurredAt`, then `createdAt`, then id. |
| Known inquiry with no events | GET `/api/inquiries/{id}/events` for an existing inquiry before listed events exist | `200` with `{ events: [] }`. |
| Unknown inquiry events | GET `/api/inquiries/missing/events` | `404` with a bounded error response. |
| Raw data leakage guard | Event history after inquiry capture and AI/routing work | Response does not include original message text, raw prompt, raw model response, or raw `metadata`. |
| Naming bridge guard | Accepted and rejected AI qualification events exist for separate inquiries | Accepted history item has `eventType: "ai_qualification_validated"` plus `eventKey: "qualification_completed"`; rejected history item has `eventKey: "qualification_rejected"` and no qualification-completed alias. |
| Atomic write failure | Inject failure into AI qualification or routing atomic save path | No partial AI result, route snapshot, status mutation, or event-history row remains after the failed save. |
| No-write path | Trigger stale current result, protected manual route, unsupported category, or unchanged idempotent policy path | History stays unchanged and does not include invented qualification-completed, route-decided, or hold-created summaries. |
| Manual change redaction | Manual qualification event contains raw previous/new values | Event history summarizes changed fields without echoing raw `previousValue` or `newValue`. |

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | AI service/schema/history/API tests prove accepted AI qualification is durably recorded and exposed as qualification completed without adding a duplicate stored event type. |
| AC2 | Routing policy/history/API tests prove auto-route events include route target, assignment mode, reason, actor type, source AI result id, confidence, outcome, and config version. |
| AC3 | Routing policy/history/API tests prove held decisions include `hold_created` with named hold reason and supporting proof fields. |
| AC4 | History/API tests prove compact chronological sanitized output and no raw metadata/data leakage. |
| AC5 | Repository/history tests prove stable ordering, filtering compatibility, and in-memory/Prisma parity when persistence behavior is touched. |
| AC6 | Failure-injection service/repository tests prove AI result, route snapshot, inquiry status, and event writes stay atomic. |
| AC7 | Service/history/API tests prove rejected, stale, idempotent, protected, unsupported, and no-write paths do not create success summaries or duplicate events. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.7-Record-Qualification-and-Routing-Events]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Inquiry-Log-and-Status-Tracking]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Reporting]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.5-Status-and-Audit-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.6-Reporting-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#15-Quality-and-Verification-Plan]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/implementation-artifacts/2-6-apply-deterministic-routing-policy.md#Review-Findings]
- [Source: _bmad-output/implementation-artifacts/2-6-apply-deterministic-routing-policy.md#Completion-Notes-List]
- [Source: prisma/schema.prisma]
- [Source: src/server/status-audit/schema.ts]
- [Source: src/server/status-audit/repository.ts]
- [Source: src/server/ai-enrichment/service.ts]
- [Source: src/server/routing/policy.ts]
- [Source: package.json#scripts]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- 2026-06-22: Focused red tests failed on missing `history.ts` and event route, then passed after implementing the status-audit history helper and thin API.
- 2026-06-22: A parallel typecheck/build attempt produced transient missing `.next/types` errors while Next regenerated build types; the required commands were rerun serially and passed.
- 2026-06-22: Final verification passed: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.

### Implementation Plan

- Create a compact status-audit history boundary that derives safe event summaries from strict durable events.
- Add a thin event-history proof API for inquiry activity traces.
- Strengthen AI qualification, route, and hold event assertions so future exception handling and reporting can rely on event history rather than current-state inference.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Story context preserves existing bounded event vocabulary and maps accepted AI qualification to the product concept `qualification_completed` only at the history/summary layer.
- Party Mode hardening added atomicity, top-level event source-of-truth, `source` in history items, no-current-state-reconstruction, inquiry-scoped API behavior, ordering, and manual-change redaction guidance.
- Implemented `src/server/status-audit/history.ts` as the compact event-history boundary with explicit mappers for AI qualification, rejected AI qualification, route, hold, status, and manual qualification events.
- Added `GET /api/inquiries/[inquiryId]/events`, returning `{ events }`, `404` for unknown inquiries, and compact chronological summaries without raw metadata or original message payloads.
- Strengthened producer and schema tests for accepted AI qualification metadata, route/hold policy metadata, naming bridge behavior, idempotent reruns, same-timestamp ordering, manual-change redaction, and atomic rollback.
- Code review patch added a stale-current-AI guard before routing writes, required rejected AI event summaries to identify the persisted AI qualification result, and strengthened rollback proof tests.
- No UI was changed; `npm run test:e2e` was not run per story guidance.

### File List

- _bmad-output/implementation-artifacts/2-7-record-qualification-and-routing-events.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- src/app/api/inquiries/[inquiryId]/events/route.ts
- src/server/ai-enrichment/repository.test.ts
- src/server/ai-enrichment/service.test.ts
- src/server/routing/policy.test.ts
- src/server/status-audit/history.ts
- src/server/status-audit/history.test.ts
- src/server/status-audit/index.ts
- src/server/status-audit/schema.test.ts
- tests/api/inquiry-events-route.test.ts

## Change Log

- 2026-06-21: Created Story 2.7 context and set status to ready-for-dev.
- 2026-06-21: Party Mode hardening clarified stored event type vs history event key, API response shape, summary mapper safety, idempotent history checks, and raw-data leakage tests.
- 2026-06-21: Applied additional Party Mode hardening for atomic writes, top-level event identity, source exposure, inquiry scoping, ordering, and manual-change redaction.
- 2026-06-22: Implemented event-history summaries, proof API, producer guardrail tests, and final verification; moved story to review.
- 2026-06-22: Completed full code review, applied stale-current routing and rollback-proof patches, verified, and moved story to done.
