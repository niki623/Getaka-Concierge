---
baseline_commit: NO_VCS
---

# Story 1.5: Record Foundational Inquiry Events

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an operations lead,
I want the system to emit durable events for intake activity,
so that later oversight and reporting can explain what happened without inferring everything from current state.

## Acceptance Criteria

1. Given a message is received through the demo intake path, when the system accepts the message, then it records a `message_received` event, and the event includes inquiry reference if available, source, timestamp, actor type, and relevant metadata.
2. Given a new inquiry is created, when persistence succeeds, then the system records an `inquiry_created` event, and the event preserves the active business configuration identifier and version.
3. Given a duplicate or possible duplicate is detected, when the duplicate check completes, then the system records a `duplicate_detected` or `duplicate_suspected` event, and the event includes enough context to support later audit and reporting.

## Tasks / Subtasks

- [x] Define the foundational event contract and storage model. (AC: 1, 2, 3)
  - [x] Add an event schema under a status/audit boundary, recommended `src/server/status-audit/schema.ts`, rather than hiding events inside React pages or route handlers.
  - [x] Define event types exactly or equivalently as `message_received`, `inquiry_created`, `duplicate_detected`, and `duplicate_suspected`.
  - [x] Define actor types exactly or equivalently as `staff`, `system`, and `channel`. Manual entry and simulated samples should use `staff` until auth exists; webhook or adapter-driven inputs should use `channel` or `system`.
  - [x] Use existing inbound source values from `inboundMessageSourceSchema`; do not add a separate event-only source enum. Current accepted sources include `manual_entry`, `simulated_sample`, and `messenger_webhook`, with future adapter sources already shaped in Story 1.3.
  - [x] Define an `InquiryEvent` record shape with at least: `id`, nullable `inquiryId`, `eventType`, `source`, `actorType`, nullable `actorId`, nullable `businessConfigVersionId`, nullable `businessConfigKey`, nullable `businessConfigVersion`, `metadata`, `occurredAt`, and `createdAt`.
  - [x] Keep metadata structured and queryable enough for future reporting. Do not store only free-text notes.
  - [x] Do not duplicate raw original message text in event metadata unless there is a specific audit need. The `Inquiry` row already stores sensitive message content.
- [x] Persist events in Prisma and keep in-memory parity. (AC: 1, 2, 3)
  - [x] Update `prisma/schema.prisma` with an `InquiryEvent` model or equivalent relation.
  - [x] Add `prisma/migrations/0005_record_foundational_inquiry_events/migration.sql`.
  - [x] Add indexes for future lookup, recommended `(inquiryId, occurredAt)`, `(eventType, occurredAt)`, `(source, occurredAt)`, and `(businessConfigKey, businessConfigVersion)`.
  - [x] Prefer `onDelete: SetNull` for the optional inquiry relation so audit events can survive inquiry cleanup or test teardown when needed.
  - [x] Implement `InMemoryInquiryEventRepository` and `PrismaInquiryEventRepository` or equivalent status-audit repositories with defensive cloning on in-memory reads.
  - [x] Keep the existing `globalThis` fallback pattern for local/test parity when no `DATABASE_URL` exists.
- [x] Record accepted message events through the shared inquiry creation flow. (AC: 1)
  - [x] Route event creation through `createInquiryFromInboundMessage`, because both capture input and future connectors already converge there.
  - [x] For every accepted message that reaches successful service completion, record `message_received`.
  - [x] Record exactly one `message_received` event per accepted capture attempt. Do not enforce global uniqueness on `message_received`; inquiry idempotency remains owned by Story 1.4 duplicate logic.
  - [x] Include the accepted source, channel, received timestamp, optional channel message id, sender identity metadata when available, attachment-reference count and types, actor type, and the referenced inquiry id once known.
  - [x] Populate `message_received.inquiryId` with the created inquiry id for new unique and duplicate-candidate rows, and with the matched existing inquiry id for exact duplicate retries. It should remain `null` only if an implementation records the event before inquiry resolution and then updates it in the same accepted transaction.
  - [x] Do not record events for invalid payloads, failed normalization, failed source/channel validation, missing explicit config `404`, inactive config `409`, missing active default `409`, or failed inquiry persistence.
- [x] Record inquiry creation events only when a new inquiry row is persisted. (AC: 2)
  - [x] Record `inquiry_created` for `created_unique` and `duplicate_candidate_created` results.
  - [x] Do not record `inquiry_created` for exact `channelMessageId` idempotent retries that return `existing_returned`.
  - [x] Preserve the active configuration snapshot on the event: `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion`.
  - [x] Include initial lifecycle status `New`, processing status `Pending`, source, channel, and created inquiry id in metadata.
- [x] Record duplicate outcome events without changing Story 1.4 behavior. (AC: 3)
  - [x] For exact duplicate retries, record `duplicate_detected` with disposition `existing_returned`, match type `channel_message_id`, matched existing inquiry id, product channel, channel message id, actor type, and duplicate check timestamp.
  - [x] For duplicate candidates, record `duplicate_suspected` with disposition `duplicate_candidate_created`, match type `sender_normalized_message_window`, candidate inquiry id, matched existing inquiry id, reason `duplicate_suspected`, duplicate window milliseconds, actor type, and duplicate check timestamp.
  - [x] Do not record duplicate events for `created_unique` results.
  - [x] Do not merge inquiries, overwrite original messages, alter attachment ownership, or introduce fuzzy string-similarity suppression.
- [x] Keep persistence behavior reliable and boring. (AC: 1, 2, 3)
  - [x] Follow this implementation sequence: validate capture/inbound payload, normalize inbound message, resolve active configuration, run Story 1.4 duplicate checks, then persist inquiry/events according to the outcome.
  - [x] For the Prisma path, persist a new unique inquiry plus `message_received` and `inquiry_created` in one transaction or nested write.
  - [x] For the Prisma path, persist a duplicate-candidate inquiry plus `message_received`, `inquiry_created`, and `duplicate_suspected` in one transaction or nested write.
  - [x] For exact duplicate retries, first resolve the existing inquiry, then persist `message_received` and `duplicate_detected` together, including the unique-constraint race fallback path.
  - [x] Preserve event ordering for reads and tests: `message_received` before `inquiry_created` for unique rows; `message_received`, `inquiry_created`, then `duplicate_suspected` for duplicate candidates; `message_received` before `duplicate_detected` for exact duplicates.
  - [x] If event persistence fails, do not return a successful accepted-message response that lacks the required audit event.
  - [x] Preserve exact duplicate race handling from Story 1.4: `P2002` should still re-read the existing inquiry and return `existing_returned`.
- [x] Add focused verification. (AC: 1, 2, 3)
  - [x] Add schema tests for event type, actor type, event record shape, and required metadata boundaries.
  - [x] Add service tests proving a unique inquiry emits `message_received` and `inquiry_created`.
  - [x] Add service tests proving an exact duplicate retry emits `message_received` and `duplicate_detected`, does not emit `inquiry_created`, and leaves inquiry count unchanged.
  - [x] Add service tests proving a no-ID duplicate candidate emits `message_received`, `inquiry_created`, and `duplicate_suspected`.
  - [x] Add service tests proving invalid payloads and configuration failures emit no events.
  - [x] Add failure-injection service tests proving event repository write failures prevent accepted success responses.
  - [x] Add conditional Prisma tests proving the new-inquiry transaction rolls back if required event persistence fails.
  - [x] Add regression coverage proving the Story 1.4 exact-duplicate unique-constraint race fallback still records the duplicate outcome events after the existing inquiry is re-read.
  - [x] Add repository tests proving event list/filter methods return cloned records and stable ordering.
  - [x] Extend API route tests by injecting the in-memory event repository and asserting events after `POST /api/inquiries`; do not require a new API endpoint.
  - [x] Extend conditional Prisma integration tests to persist and query foundational events when `TEST_DATABASE_URL` exists. Delete events before inquiries in teardown.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` before moving to review.

### Review Findings

- [x] [Review][Patch] Make event persistence rollback/atomicity explicit for repositories that cannot transact events [src/server/inquiries/service.ts:353]
- [x] [Review][Patch] Restrict exact-duplicate race fallback to `channel + channelMessageId` unique violations [src/server/inquiries/service.ts:329]
- [x] [Review][Patch] Enforce required top-level inquiry/config fields for creation and duplicate events [src/server/status-audit/schema.ts:93]
- [x] [Review][Patch] Enforce internal consistency for event metadata such as attachment counts and duplicate match signals [src/server/status-audit/schema.ts:33]
- [x] [Review][Patch] Add API event assertions for exact duplicates and duplicate candidates [tests/api/inquiries-route.test.ts:80]
- [x] [Review][Patch] Expand conditional Prisma assertions for persisted event references, actor/source/timestamps, and metadata [tests/integration/inquiry-persistence.test.ts:99]
- [x] [Review][Defer] Guard destructive PostgreSQL integration cleanup against non-test databases [tests/integration/inquiry-persistence.test.ts:32] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Story 1.1 is done and seeded `generic-operations-demo@1.0.0` as the active default configuration plus `home-services-demo@1.0.0` as a second active non-default configuration.
- Story 1.2 is done and added durable inquiry persistence, `GET`/`POST /api/inquiries`, `/intake`, `/inquiries`, config snapshotting, and initial status values `New` and `Pending`.
- Story 1.3 is done and added deterministic `InboundMessage` normalization, reference-only attachment persistence, and future-shaped connector sources/channels.
- Story 1.4 is done and added duplicate prevention with exact `channel + channelMessageId` idempotency, duplicate-candidate metadata, race fallback handling, and duplicate-aware API/intake/log proof surfaces.
- Story 1.4 explicitly deferred Story 1.5 durable events: `message_received`, `inquiry_created`, `duplicate_detected`, and `duplicate_suspected`.
- Current installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.
- Latest npm versions checked during story creation: Next `16.2.9`, Prisma `7.8.0`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`. This repo is installed and locked on Prisma `6.19.3`; do not upgrade Prisma in this story.
- Git has no commits yet (`git log -5 --oneline` fails because `main` has no commits), so use the completed story files and live source as the implementation baseline.
- No `project-context.md` exists in this checkout; use the planning artifacts, implementation artifacts, and source files as project context.

### Current Files To Read Before Editing

- `prisma/schema.prisma`
  - Current state: `Inquiry` has config snapshot fields, normalized message fields, duplicate metadata fields, `AttachmentReference[]`, a self-relation for duplicate candidates, and `@@unique([channel, channelMessageId])`.
  - This story changes: add a queryable event model/table and relation back to `Inquiry`.
  - Preserve: existing duplicate indexes/unique guard, config relation with `onDelete: Restrict`, attachment relation with `onDelete: Cascade`, nullable `channelMessageId`, and initial inquiry defaults.
- `src/server/inquiries/service.ts`
  - Current state: `createInquiryFromCaptureInput` builds an inbound message; `createInquiryFromInboundMessage` validates, resolves config, checks exact duplicates, checks candidate duplicates for no-ID messages, creates a new inquiry, and catches `P2002` to return an existing inquiry.
  - This story changes: add event-repository dependency injection and record foundational events after the accepted outcome is known.
  - Preserve: configuration error classes, validation error behavior, missing/inactive config mappings, `buildExactDuplicateResult`, `buildDuplicateCandidateResult`, and exact duplicate race fallback.
- `src/server/inquiries/repository.ts`
  - Current state: in-memory and Prisma repositories create/list inquiries, find exact channel-message-id matches, find duplicate candidates, clone in-memory records, and use `globalThis` fallback when no database is configured.
  - This story changes: either keep inquiry repository unchanged and add a separate status-audit repository, or add transaction/nested-write support carefully if needed for atomic new-inquiry event persistence.
  - Preserve: `INQUIRY_LIST_LIMIT = 100`, newest-first inquiry listing, candidate lookup paging before sender filtering, and Prisma materialization through schemas.
- `src/server/inquiries/schema.ts`
  - Current state: owns capture input, repository create input, inquiry record, duplicate result, and create result schemas.
  - This story changes: only if the public service result intentionally exposes event summaries. Otherwise keep event schemas in `src/server/status-audit/schema.ts`.
  - Preserve: strict payload rejection, source/channel validation, status enums, duplicate result schemas, and date parsing.
- `src/server/inquiries/duplicate-detection.ts`
  - Current state: owns duplicate constants, status/disposition/match-type schemas, duplicate candidate window logic, and sender matching.
  - This story changes: reuse its exported constants and schemas when building duplicate event metadata.
  - Preserve: no broad fuzzy matching, no content-only matching when sender identity is missing, and candidates only match `Unique` non-closed inquiries.
- `src/server/inquiries/inbound-message.ts`
  - Current state: owns source/channel enums, attachment reference validation, deterministic text normalization, future connector sources, and `buildInboundMessageFromCaptureInput`.
  - This story changes: use parsed inbound message data as the source for `message_received` event metadata.
  - Preserve: NFC normalization, line-ending normalization, trim, repeated-whitespace collapse, no lower-casing, no translation, no raw connector blobs, and reference-only attachments.
- `src/app/api/inquiries/route.ts`
  - Current state: `GET` returns `{ inquiries }`; `POST` returns the service result with `201` for new rows and `200` for exact duplicates; safe errors map to `400`, `404`, and `409`.
  - This story changes: no route-handler change is required unless implementation deliberately exposes event summaries in the existing response.
  - Preserve: no `PUT`, `PATCH`, or `DELETE`; keep the route thin and delegate domain behavior to services.
- `tests/api/inquiries-route.test.ts`, `src/server/inquiries/service.test.ts`, `src/server/inquiries/repository.test.ts`, and `tests/integration/inquiry-persistence.test.ts`
  - Current state: cover service behavior, exact duplicate idempotency, duplicate candidates, route status codes, in-memory parity, and conditional PostgreSQL persistence.
  - This story changes: extend these patterns for event persistence and no-event failure cases.
  - Preserve: conditional PostgreSQL tests skip without `TEST_DATABASE_URL`, and integration teardown must avoid destructive shared-database assumptions.

### Recommended New Files

- `src/server/status-audit/schema.ts`
- `src/server/status-audit/types.ts`
- `src/server/status-audit/repository.ts`
- `src/server/status-audit/in-memory-event-repository.ts` if the repository implementation is split by backend.
- `src/server/status-audit/prisma-event-repository.ts` if the repository implementation is split by backend.
- `src/server/status-audit/index.ts`
- `src/server/status-audit/schema.test.ts`
- `src/server/status-audit/repository.test.ts`
- `prisma/migrations/0005_record_foundational_inquiry_events/migration.sql`

### Implementation Sequence

Implement Story 1.5 in this order so the audit behavior follows the existing inquiry pipeline instead of replacing it:

1. Validate capture input or inbound message input using the existing schemas.
2. Normalize capture input into `InboundMessage` when needed.
3. Resolve the active business configuration or explicit config reference.
4. Run the Story 1.4 exact-duplicate and duplicate-candidate checks.
5. Persist the inquiry and required events according to the outcome:
   - `created_unique`: create inquiry, `message_received`, `inquiry_created`.
   - `duplicate_candidate_created`: create inquiry, `message_received`, `inquiry_created`, `duplicate_suspected`.
   - `existing_returned`: return existing inquiry, `message_received`, `duplicate_detected`.
6. Return the existing Story 1.4 API shape and status code behavior.

### Event Contract Guidance

Use this contract or a close equivalent unless local implementation details require better names:

```ts
type InquiryEventType =
  | "message_received"
  | "inquiry_created"
  | "duplicate_detected"
  | "duplicate_suspected";

type InquiryEventActorType = "staff" | "system" | "channel";

type InquiryEventRecord = {
  id: string;
  inquiryId: string | null;
  eventType: InquiryEventType;
  source: InboundMessageSource;
  actorType: InquiryEventActorType;
  actorId: string | null;
  businessConfigVersionId: string | null;
  businessConfigKey: string | null;
  businessConfigVersion: string | null;
  metadata: Record<string, unknown>;
  occurredAt: Date;
  createdAt: Date;
};
```

Recommended metadata:

- `message_received`: `channel`, `channelMessageId`, `senderIdentifierPresent`, `senderNamePresent`, `receivedAt`, `normalizedMessageHash`, `attachmentReferenceCount`, `attachmentReferenceTypes`.
- `inquiry_created`: `status`, `processingStatus`, `businessConfigVersionId`, `businessConfigKey`, `businessConfigVersion`, `source`, `channel`.
- `duplicate_detected`: `disposition`, `matchType`, `matchedInquiryId`, `channel`, `channelMessageId`, `matchedOn`, `checkedAt`.
- `duplicate_suspected`: `disposition`, `matchType`, `candidateInquiryId`, `matchedInquiryId`, `reason`, `windowMs`, `matchedOn`, `checkedAt`.

For duplicate metadata, `matchedOn` should be a non-sensitive list of matching signals, such as `channel`, `channel_message_id`, `sender_identity`, `normalized_message_hash`, and `received_at_window`. Do not add AI category or confidence fields in Story 1.5 because classification has not been implemented yet.

Event ordering is part of the contract for implementation tests: record `message_received` first, followed by the outcome event or events. `created_unique` and `duplicate_candidate_created` create exactly one `message_received` and one `inquiry_created`; exact duplicate retries create exactly one `message_received` and one `duplicate_detected`, with no new `inquiry_created`.

Do not include complete raw customer message text, raw connector payloads, uploaded file contents, OCR output, route decisions, AI classification output, staff corrections, or status transition events in this story. If the implementation needs a message fingerprint for audit, use a deterministic hash of `normalizedMessage`, not the normalized text itself.

### Architecture Compliance

- Keep one TypeScript Next.js App Router application with modular backend code under `src/server/*`.
- Use Prisma/PostgreSQL for persisted runtime and the existing in-memory fallback for local/test parity.
- Use Zod for event runtime validation and type inference.
- Keep status/audit event code separate enough that Story 2.7 and Epic 3 can later reuse it for qualification, route, hold, correction, owner, and status events.
- Keep synchronous processing. No queues, Redis, worker processes, production channel connectors, webhooks beyond current shaped payloads, or event streaming.
- Keep AI enrichment, routing policy, staff corrections, status transition validation, reporting views, and full activity timelines out of scope.
- Treat customer, contact, site, document, and project information as sensitive. Store only what is needed for intake audit and later reporting.
- Preserve future connector extensibility: future Messenger, Viber, email, website form, web chat, and phone-note adapters should still map into `InboundMessage` before inquiry creation and event recording.

### Previous Story Intelligence

- Story 1.4 already returns duplicate dispositions to the service/API caller. Build duplicate events from that existing result instead of recalculating duplicate policy in a second place.
- Story 1.4 exact duplicate retries return the existing inquiry and HTTP `200`. Do not create a second `Inquiry` row or `inquiry_created` event for those retries.
- Story 1.4 candidate duplicates create a real inquiry row with `DuplicateCandidate` metadata. A candidate should therefore get both `inquiry_created` and `duplicate_suspected`.
- Idempotency remains defined by Story 1.4: exact `channel + channelMessageId` retries return the existing inquiry, no-ID duplicate candidates create a new linked row, and event recording must describe those outcomes without changing them.
- Story 1.4 added a race fallback where Prisma `P2002` re-reads the existing inquiry. The fallback path must still produce duplicate events after the existing inquiry is known.
- Story 1.3 established reference-only attachments. Event metadata may count attachment references and list reference types, but must not imply file contents were processed.
- Story 1.2 review fixes must not regress: strict unknown-key rejection, Messenger source/channel consistency, service-layer config lookup, safe API error mapping, bounded list reads, accessible intake feedback, bounded message previews, and shared `globalThis` fallback inquiry state for Playwright-visible flows.
- Database-backed tests should skip cleanly when `TEST_DATABASE_URL` is absent.
- The build script already runs `next build --webpack`; use `npm run build`.

### Latest Technical Notes

- Next.js Route Handlers are still file-based custom request handlers using Web `Request` and `Response` APIs, and route files support named HTTP method exports such as `GET` and `POST`. Keep `src/app/api/inquiries/route.ts` thin. [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- Prisma supports single and composite unique constraints and model indexes via schema attributes. Use queryable event columns and indexes instead of burying audit facts in an opaque note. [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- Prisma relations are model connections backed by foreign keys in relational databases. Model `InquiryEvent` as a relation to `Inquiry` when an inquiry reference exists. [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/relations]
- Prisma nested writes can create related records atomically and roll back if any operation fails. For new inquiries, prefer atomic persistence of the inquiry plus its required foundational events. [External: https://www.prisma.io/docs/orm/prisma-client/queries/transactions]
- Zod 4 is stable and the installed repo version is `4.4.3`. The repo currently uses `.superRefine`; do not mass-refactor validation style while adding event schemas. [External: https://zod.dev/packages/zod]

### Testing Requirements

- Unit and service tests should prove event emission by outcome:
  - unique creation: `message_received`, `inquiry_created`
  - exact duplicate: `message_received`, `duplicate_detected`
  - duplicate candidate: `message_received`, `inquiry_created`, `duplicate_suspected`
  - invalid payload/config failure: no events
- Test event ordering for each accepted outcome.
- Add failure-injection tests for event persistence failures. Accepted message responses must fail if required event persistence fails; Prisma new-inquiry paths must not leave partially persisted inquiries without required events.
- Repository tests should prove event filtering and ordering without depending on generated ids except when comparing returned records to previously captured ids.
- Repository contract tests should cover both in-memory and Prisma event implementations where practical. Conditional Prisma coverage can remain skipped when `TEST_DATABASE_URL` is absent.
- API tests should continue asserting `201 created_unique`, `200 existing_returned`, and `201 duplicate_candidate_created`, and should inspect the injected event repository rather than adding a premature event API.
- Prisma integration tests should prove event rows persist with correct inquiry references, config snapshots, event types, actor types, source, timestamps, and metadata.
- If transaction behavior is added to `PrismaInquiryRepository`, keep in-memory behavior logically equivalent and deterministic.
- E2E should remain the existing smoke path unless a visible event proof surface is intentionally added.

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Service/API tests prove accepted demo/manual/Messenger-shaped messages record `message_received` with source, timestamp, actor type, metadata, and inquiry id when the outcome has an inquiry reference. |
| AC2 | Service and conditional Prisma tests prove new unique and candidate inquiries record `inquiry_created` with active config id, key, and version. |
| AC3 | Service/API/integration tests prove exact duplicates record `duplicate_detected`, candidate duplicates record `duplicate_suspected`, and unique messages do not record duplicate events. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-1.5-Record-Foundational-Inquiry-Events]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#First-MVP-Slice]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-1-Configurable-Inquiry-Intake-and-Durable-Log]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Canonical-Inquiry-State-Model]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Inquiry-Log-and-Status-Tracking]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Non-Functional-Requirements]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.5-Status-and-Audit-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#15-Quality-and-Verification-Plan]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/1-4-prevent-duplicate-inquiry-creation.md#Previous-Story-Intelligence]
- [Source: _bmad-output/implementation-artifacts/deferred-work.md]
- [Source: package.json#scripts]
- [Source: package.json#dependencies]
- [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/relations]
- [External: https://www.prisma.io/docs/orm/prisma-client/queries/transactions]
- [External: https://zod.dev/packages/zod]

## Dev Agent Record

### Agent Model Used

Codex (GPT-5)

### Debug Log References

- `npm test -- --run src/server/status-audit/schema.test.ts src/server/status-audit/repository.test.ts src/server/inquiries/service.test.ts tests/api/inquiries-route.test.ts tests/integration/inquiry-persistence.test.ts` - passed, 31 tests passed, 3 conditional Prisma tests skipped locally.
- `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build` - passed; Vitest reported 76 passed and 7 skipped, and Next build completed.
- `npm run test:e2e` - passed, 2 tests passed.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Added `src/server/status-audit` event contracts and repositories for foundational inquiry events, with structured Zod metadata and no raw message text duplication.
- Added Prisma `InquiryEvent` persistence with the required indexes, optional inquiry relation using `onDelete: SetNull`, and in-memory fallback parity through `globalThis`.
- Routed event recording through `createInquiryFromInboundMessage` for unique, exact duplicate, duplicate candidate, and race-fallback outcomes while preserving the Story 1.4 response and duplicate behavior.
- Added Prisma transaction support for new inquiry plus required event writes, and in-memory rollback behavior when event persistence fails.
- Added schema, repository, service, API, and conditional Prisma coverage for event ordering, config snapshots, duplicate outcome metadata, no-event failure paths, and transaction rollback.
- Applied code-review patches for rollback preconditions, scoped `P2002` duplicate fallback, stricter event metadata validation, API duplicate-event assertions, and expanded Prisma event-row assertions.

### File List

- `_bmad-output/implementation-artifacts/1-5-record-foundational-inquiry-events.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `prisma/schema.prisma`
- `prisma/migrations/0005_record_foundational_inquiry_events/migration.sql`
- `src/server/inquiries/repository.ts`
- `src/server/inquiries/service.ts`
- `src/server/inquiries/service.test.ts`
- `src/server/inquiries/types.ts`
- `src/server/status-audit/index.ts`
- `src/server/status-audit/repository.ts`
- `src/server/status-audit/repository.test.ts`
- `src/server/status-audit/schema.ts`
- `src/server/status-audit/schema.test.ts`
- `src/server/status-audit/types.ts`
- `tests/api/inquiries-route.test.ts`
- `tests/integration/inquiry-persistence.test.ts`

## Change Log

- 2026-06-18: Created ready-for-dev story context for Story 1.5.
- 2026-06-18: Implemented foundational inquiry event recording and moved Story 1.5 to review.

## Open Questions

- None blocking. Actor ids should remain nullable until staff authentication exists; use actor type plus source/channel metadata for this foundational event pass.
