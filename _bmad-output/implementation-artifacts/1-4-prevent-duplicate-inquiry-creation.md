---
baseline_commit: NO_VCS
---

# Story 1.4: Prevent Duplicate Inquiry Creation

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a staff user,
I want repeated processing of the same customer message to avoid creating duplicate active inquiries,
so that the inquiry log stays trustworthy.

## Acceptance Criteria

1. Given a message with the same non-empty `channelMessageId` and product `channel` has already created an inquiry, when the same message is processed again, then the system returns or references the existing inquiry, returns an exact-duplicate result to the caller, and does not create a second active inquiry row.
2. Given a message is retried without a stable channel message identifier, when sender identity, normalized content, product channel, and received time fall within the configured duplicate window, then the system creates a traceable duplicate candidate or duplicate-suspected record, links it to the likely existing inquiry, uses the `duplicate_suspected` reason, and does not silently discard the new message.
3. Given two messages partially overlap but differ materially in request details, when the duplicate check runs, then the system records a duplicate-check result without discarding the new message silently, and ambiguous cases are only linked as candidates instead of being merged or suppressed.

## Tasks / Subtasks

- [x] Define duplicate policy and result contract. (AC: 1, 2, 3)
  - [x] Add a focused duplicate-detection module under `src/server/inquiries`, such as `duplicate-detection.ts`, instead of putting policy in the route handler or UI.
  - [x] Define a named MVP duplicate window, recommended `DUPLICATE_CANDIDATE_WINDOW_MS = 24 * 60 * 60 * 1000`, and export it for tests. Treat this as product-level configuration for this story; do not add a self-service admin setting yet.
  - [x] Define result values equivalent to:
    - `created_unique`
    - `existing_returned`
    - `duplicate_candidate_created`
  - [x] Define match-kind values equivalent to:
    - `none`
    - `channel_message_id`
    - `sender_normalized_message_window`
  - [x] Preserve Story 1.3 normalization rules. Do not lower-case, summarize, translate, redact, or tokenize `normalizedMessage` for duplicate matching in this story.
- [x] Persist duplicate-check metadata without building the full hold/event system. (AC: 2, 3)
  - [x] Update `prisma/schema.prisma` and add `prisma/migrations/0004_prevent_duplicate_inquiries/migration.sql` or the next migration folder.
  - [x] Add fields on `Inquiry` or an equivalent small relation so created rows can record:
    - duplicate check status, recommended values `Unique` and `DuplicateCandidate`
    - duplicate match type, such as `sender_normalized_message_window`
    - matched existing inquiry id when a candidate is created
    - duplicate reason, using the existing seeded hold reason key `duplicate_suspected`
    - duplicate checked timestamp
    - duplicate window seconds or milliseconds used
  - [x] Add indexes for candidate lookup and review, such as `duplicateCheckStatus + receivedAt` and matched inquiry id.
  - [x] Add a race-safe exact-ID uniqueness guard for non-empty channel message ids. Preferred: a database unique constraint or index over `(channel, channelMessageId)` for non-null ids, with service-level handling for duplicate-key errors. Do not delete or merge existing rows in the migration.
  - [x] Keep attachment references owned by their created inquiry. Do not infer duplicate behavior from attachment URLs, labels, notes, or `contentProcessed`.
- [x] Implement duplicate checking in the inquiry service. (AC: 1, 2, 3)
  - [x] Route both `createInquiryFromCaptureInput` and `createInquiryFromInboundMessage` through the same duplicate-check path after inbound-message parsing and configuration resolution, but before creating a new inquiry row.
  - [x] Add repository methods equivalent to:
    - find existing inquiry by `channel + channelMessageId`
    - find candidate inquiries by channel, sender identity, normalized message, and received-time window
    - create inquiry with duplicate metadata
  - [x] Exact `channelMessageId` retry behavior: if a non-empty `channelMessageId` match exists, return the existing inquiry with result `existing_returned`, do not create a new row, and make the API return `200`.
  - [x] Candidate behavior without `channelMessageId`: only flag a candidate when the product channel matches, sender identity matches, `normalizedMessage` matches exactly, and `receivedAt` is within the duplicate window. Prefer `senderIdentifier` exact match when both records have it; otherwise use a deterministic normalized `senderName` match. If no sender identity exists, do not fuzzy-match by content alone.
  - [x] Partial-overlap behavior: do not implement broad fuzzy NLP or string-similarity suppression. If content differs materially, create a normal inquiry with result `created_unique` unless the implementation intentionally flags it as a non-suppressing candidate.
  - [x] Preserve initial lifecycle status `New` and processing status `Pending`. Because hold/exception handling is not implemented yet, represent duplicate suspicion through duplicate metadata and log/UI copy, not a new lifecycle status.
  - [x] Keep explicit config lookup behavior unchanged: missing explicit config is `404`; inactive explicit config and missing active default are `409`.
- [x] Extend API and staff proof surfaces. (AC: 1, 2, 3)
  - [x] Update `POST /api/inquiries` to return a duplicate result alongside the inquiry, for example `{ inquiry, duplicate }`.
  - [x] Return `201` for newly created unique and duplicate-candidate rows; return `200` when an exact duplicate returns the existing inquiry.
  - [x] Keep `GET /api/inquiries` newest-first, read-only, and bounded by `INQUIRY_LIST_LIMIT`.
  - [x] Keep unsupported mutation methods absent.
  - [x] Add an optional `channelMessageId` field to `/intake` so manual/demo testing can prove exact retry behavior.
  - [x] Update `/intake` success feedback so exact duplicate responses say the existing inquiry was referenced, not newly captured.
  - [x] Update `/inquiries` with compact text for duplicate metadata, such as `Unique`, `Duplicate suspected`, and matched inquiry id when available. Do not build the full Epic 3 queue/detail/held review UI.
- [x] Preserve scope, privacy, and future-story boundaries. (AC: 1, 2, 3)
  - [x] Do not implement Story 1.5 durable `message_received`, `inquiry_created`, `duplicate_detected`, or `duplicate_suspected` events. Leave event creation to Story 1.5.
  - [x] Do not implement AI enrichment, classification, missing-field extraction, deterministic routing, owner assignment, correction workflows, reporting, production webhooks, retry queues, OAuth, signature validation, file upload, OCR, or customer reply drafting.
  - [x] Do not silently discard customer messages except exact `channelMessageId` idempotent retries where the existing inquiry is explicitly returned.
  - [x] Do not merge two inquiry records or mutate the original message of an existing inquiry.
  - [x] Continue rejecting unknown payload fields and unsafe attachment payloads.
- [x] Add focused verification. (AC: 1, 2, 3)
  - [x] Replace the Story 1.3 service regression that accepted repeated `channelMessageId` values with exact duplicate idempotency coverage.
  - [x] Add service tests proving exact same `channel + channelMessageId` returns the first inquiry, reports `existing_returned`, and leaves the inquiry count unchanged.
  - [x] Add service tests proving repeated no-ID messages with same sender identity, same channel, same normalized content, and received timestamps inside the window create a duplicate candidate linked to the earlier inquiry.
  - [x] Add service tests proving same content outside the duplicate window creates a unique inquiry.
  - [x] Add service tests proving same content without sender identity does not become a duplicate candidate.
  - [x] Add service tests proving materially different content is not suppressed.
  - [x] Add schema tests for duplicate result/status/match-type values and stored inquiry duplicate metadata.
  - [x] Add API tests for `201 created_unique`, `200 existing_returned`, and `201 duplicate_candidate_created`.
  - [x] Add conditional Prisma integration coverage proving the exact-ID uniqueness guard works and duplicate-candidate metadata persists when `TEST_DATABASE_URL` exists.
  - [x] Extend Playwright smoke coverage to submit the same channel message id twice and see the existing-inquiry feedback without a second visible row.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` before moving to review.

### Review Findings

- [x] [Review][Patch] Candidate detection runs when a new stable `channelMessageId` is present [src/server/inquiries/service.ts:98]
- [x] [Review][Patch] Sender-name fallback misses candidates when only one side has `senderIdentifier` [src/server/inquiries/duplicate-detection.ts:87]
- [x] [Review][Patch] Repeated no-ID retries can link to the previous duplicate candidate instead of the original inquiry [src/server/inquiries/duplicate-detection.ts:67]
- [x] [Review][Patch] Prisma candidate lookup caps rows before sender filtering can find the matching candidate [src/server/inquiries/repository.ts:151]
- [x] [Review][Patch] In-memory repository does not enforce exact-ID uniqueness on create like the Prisma path [src/server/inquiries/repository.ts:18]
- [x] [Review][Defer] Harden migration path for pre-existing duplicate non-empty `channelMessageId` rows [prisma/migrations/0004_prevent_duplicate_inquiries/migration.sql:15] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Story 1.1 is complete and seeded `generic-operations-demo@1.0.0` as the active default configuration and `home-services-demo@1.0.0` as a second active non-default configuration.
- Story 1.2 is complete and added durable inquiry persistence, `GET`/`POST /api/inquiries`, `/intake`, `/inquiries`, config snapshotting, and the initial status values `New` and `Pending`.
- Story 1.3 is complete and added `InboundMessage`, deterministic message normalization, reference-only `AttachmentReference` persistence, future-shaped connector fixtures, and attachment UI/API coverage.
- Story 1.3 deliberately left duplicate-looking messages with the same `channelMessageId` accepted. Story 1.4 must now replace that regression with exact-ID duplicate prevention.
- Current installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.
- `npm view prisma version` reports Prisma `7.8.0`, but this project is currently installed and locked on Prisma `6.19.3`. Do not upgrade Prisma in this story.
- Git has no commits yet (`git log -5 --oneline` fails because `main` has no commits), so use the prior story files and live source as the implementation baseline.
- No `project-context.md` exists in this checkout; use the planning artifacts, implementation artifacts, and source files as project context.

### Current Files To Read Before Editing

- `prisma/schema.prisma`
  - Current state: `Inquiry` has config snapshot fields, source/channel/sender/message/timestamps/status fields, non-unique `@@index([channel, channelMessageId])`, and `AttachmentReference[]`.
  - This story changes: add duplicate metadata and an exact-ID uniqueness guard.
  - Preserve: config relation with `onDelete: Restrict`, attachment relation with `onDelete: Cascade`, newest-first query indexes, and nullable `channelMessageId`.
- `src/server/inquiries/inbound-message.ts`
  - Current state: owns source/channel enums, `captureToInboundMessageInputSchema`, strict attachment validation, `normalizeMessageText`, source/channel consistency checks, and deterministic `normalizedMessage` validation.
  - This story changes: reuse this normalized output for duplicate checks.
  - Preserve: NFC normalization, line-ending normalization, trim, repeated-whitespace collapse, no lower-casing, no translation, no summarization, no raw connector blobs.
- `src/server/inquiries/schema.ts`
  - Current state: validates capture input, repository create input, `InquiryRecord`, status enums, and attachment references.
  - This story changes: add duplicate metadata schemas and the service/API duplicate result schema or types.
  - Preserve: strict payload rejection, max lengths, date parsing, and source/channel consistency.
- `src/server/inquiries/repository.ts`
  - Current state: `InMemoryInquiryRepository` and `PrismaInquiryRepository` implement `create`, `list`, defensive cloning, bounded newest-first list reads, and a non-production `globalThis` fallback repository.
  - This story changes: add lookup methods for exact ids and candidate searches, plus create support for duplicate metadata.
  - Preserve: `INQUIRY_LIST_LIMIT = 100`, newest-first sorting, Prisma materialization through schemas, production `DATABASE_URL` guard, and defensive cloning.
- `src/server/inquiries/service.ts`
  - Current state: `createInquiryFromCaptureInput` builds an inbound message, `createInquiryFromInboundMessage` validates the normalized contract, resolves config, and directly calls repository `create`.
  - This story changes: insert duplicate detection between config resolution and create, and return a duplicate result to the caller.
  - Preserve: configuration error classes, dependency injection, `getDefaultBusinessConfig`, `getBusinessConfigVersion`, and test dependency hooks.
- `src/app/api/inquiries/route.ts`
  - Current state: `GET` returns `{ inquiries }`, `POST` returns `201 { inquiry }`, and errors map to `400`/`404`/`409`.
  - This story changes: `POST` returns `{ inquiry, duplicate }` and uses `200` for exact duplicate returns.
  - Preserve: no `PUT`, `PATCH`, or `DELETE`; route handler delegates domain behavior to services.
- `src/app/intake/page.tsx`
  - Current state: compact client form for source/channel/sender/timestamp/message plus one reference-only attachment note.
  - This story changes: add optional `channelMessageId` input and duplicate-aware success copy.
  - Preserve: duplicate-submit guard, invalid timestamp handling, accessible status/error feedback, no upload UI.
- `src/app/inquiries/page.tsx`
  - Current state: read-only compact table showing sender, channel, source, status, processing, received time, config, attachments, and original-message preview.
  - This story changes: show duplicate metadata compactly.
  - Preserve: simple log scope, newest-first service read, bounded message preview, text labels for status, and no full queue/detail behavior.

### Duplicate Policy Contract

Use this contract or a very close equivalent unless implementation details require a better local name:

```ts
type DuplicateCheckStatus = "Unique" | "DuplicateCandidate";

type DuplicateDisposition =
  | "created_unique"
  | "existing_returned"
  | "duplicate_candidate_created";

type DuplicateMatchType =
  | "none"
  | "channel_message_id"
  | "sender_normalized_message_window";

type DuplicateCheckResult = {
  disposition: DuplicateDisposition;
  matchType: DuplicateMatchType;
  matchedInquiryId: string | null;
  reason: "duplicate_suspected" | null;
  checkedAt: Date;
  windowMs: number | null;
};

type CreateInquiryResult = {
  inquiry: InquiryRecord;
  duplicate: DuplicateCheckResult;
};
```

Required behavior:

- Existing exact ID: `existing_returned`, `channel_message_id`, matched existing inquiry id, HTTP `200`, no new row.
- New unique row: `created_unique`, `none`, no matched inquiry id, HTTP `201`, row stores duplicate status `Unique`.
- New candidate row: `duplicate_candidate_created`, `sender_normalized_message_window`, matched existing inquiry id, HTTP `201`, row stores duplicate status `DuplicateCandidate` and reason `duplicate_suspected`.

### Recommended Prisma Shape

The exact field names may vary, but the stored facts must be equivalent:

```prisma
model Inquiry {
  id                          String                @id @default(cuid())
  businessConfigVersionId     String
  businessConfigKey           String
  businessConfigVersion       String
  source                      String
  channel                     String
  channelMessageId            String?
  senderIdentifier            String?
  senderName                  String?
  originalMessage             String
  normalizedMessage           String?
  receivedAt                  DateTime
  status                      String                @default("New")
  processingStatus            String                @default("Pending")
  duplicateCheckStatus        String                @default("Unique")
  duplicateMatchType          String?
  duplicateMatchedInquiryId   String?
  duplicateReason             String?
  duplicateCheckedAt          DateTime?
  duplicateWindowMs           Int?
  createdAt                   DateTime              @default(now())
  updatedAt                   DateTime              @updatedAt
  businessConfigVersionRef    BusinessConfigVersion @relation(fields: [businessConfigVersionId], references: [id], onDelete: Restrict)
  duplicateMatchedInquiry     Inquiry?              @relation("DuplicateCandidates", fields: [duplicateMatchedInquiryId], references: [id], onDelete: SetNull)
  duplicateCandidates         Inquiry[]             @relation("DuplicateCandidates")
  attachmentReferences        AttachmentReference[]

  @@index([businessConfigVersionId])
  @@index([businessConfigKey, businessConfigVersion])
  @@index([status, receivedAt])
  @@index([processingStatus, receivedAt])
  @@index([channel, receivedAt])
  @@index([channel, channelMessageId])
  @@index([duplicateCheckStatus, receivedAt])
  @@index([duplicateMatchedInquiryId])
}
```

Notes:

- Prefer a unique guard for non-empty `(channel, channelMessageId)` in the migration. If implemented as Prisma `@@unique([channel, channelMessageId])`, confirm nullable values behave correctly for PostgreSQL and update generated client types. If implemented as manual SQL, keep repository lookups explicit with `findFirst`.
- Do not add uniqueness on normalized content, sender names, attachment fields, or original message text. Those are candidate signals, not identity keys.
- Do not use a raw JSON blob to hide duplicate metadata. Keep the result queryable for Story 1.5 events, Story 3 review surfaces, and Story 4 reporting.
- Do not backfill old rows as candidates. Existing rows can default to `Unique` unless explicit duplicate evidence is created by this story's flows.

### Repository And Service Guardrails

- Exact-ID lookup must ignore empty or absent `channelMessageId`.
- Exact-ID matching should include product `channel`. Do not include `source` in the exact key unless a future connector proves two sources can emit the same channel/id namespace.
- Candidate lookup should compare:
  - same product `channel`
  - same `normalizedMessage`
  - same sender identity, preferring `senderIdentifier`; if identifiers are absent, use a deterministic normalized sender-name comparison
  - absolute `receivedAt` delta within the duplicate window
  - not `Closed` if lifecycle statuses later include closed rows in this dataset
- Candidate lookup must not match on missing sender identity.
- Candidate rows should keep their own original message, normalized message, sender fields, config snapshot, attachments, and timestamps. They should link to the matched inquiry but not overwrite it.
- Race safety matters. With Prisma, exact duplicates can arrive concurrently. Use a database unique guard and catch the duplicate-key case to re-read the existing inquiry, or use an equivalent atomic pattern. Do not rely only on "check then create" without a database guard.
- Keep the in-memory repository behavior logically equivalent to Prisma behavior for unit and route tests.

### Previous Story Intelligence

- Story 1.3 routes all creation through `createInquiryFromInboundMessage`. Story 1.4 should extend that path rather than recreating manual-form parsing or adding connector-specific branches.
- Story 1.3 added deterministic normalized content specifically to make downstream duplicate checks possible. Use `normalizedMessage`; do not recalculate with different rules.
- Story 1.3 established that attachment references are reference-only and one-to-one with an inquiry. Do not dedupe attachments.
- Story 1.2 review fixes must not regress: strict unknown-key rejection, Messenger source/channel consistency, service-layer config lookup, safe API error mapping, bounded list reads, accessible intake feedback, bounded message previews, and shared `globalThis` fallback inquiry state for Playwright-visible flows.
- Database-backed tests should skip cleanly when `TEST_DATABASE_URL` is absent.
- The build script already runs `next build --webpack`; use `npm run build`.

### Architecture Compliance

- Keep one TypeScript Next.js App Router application with modular backend code under `src/server/*`.
- Keep duplicate prevention in the `inquiries` module. Do not put inquiry duplicate policy in `configuration`, route handlers, or React components.
- Use Prisma/PostgreSQL for persisted runtime and the existing in-memory fallback for local/test parity.
- Use Zod for runtime validation and type inference.
- Keep synchronous processing. No queues, Redis, worker processes, or production connector infrastructure.
- Treat customer, contact, site, document, and project information as sensitive.
- Store only data needed for intake, duplicate prevention, follow-up, and reporting.
- Preserve future connector extensibility: future Messenger, Viber, email, website form, web chat, and phone-note adapters still map into `InboundMessage` before inquiry creation.

### Latest Technical Notes

- Next.js Route Handlers still support exporting HTTP method functions such as `GET` and `POST` from `route.ts`; keep route files thin and delegate duplicate behavior to services. [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- Prisma models represent application-domain entities and support `@unique` and `@@unique` constraints for single or composite uniqueness; exact channel message id idempotency should be protected by database uniqueness where possible. [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- Prisma Client transaction guidance calls out idempotent APIs and read-modify-write patterns. Exact duplicate handling is an idempotency problem, so service logic must be safe under retry and concurrency, not just under sequential tests. [External: https://www.prisma.io/docs/orm/prisma-client/queries/transactions]
- Zod 4 is stable and maps schemas to TypeScript. The current repo uses `.superRefine`; do not mass-refactor validation style in this story just because newer docs mention `.check()`. [External: https://zod.dev/packages/zod]
- Latest npm versions checked during story creation: Next `16.2.9`, Prisma `7.8.0`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`. Use the repo's installed/locked versions for implementation; do not upgrade dependencies as part of Story 1.4.

### Testing Requirements

- Unit tests should cover duplicate detection policy without hitting the database.
- Service tests should prove exact-ID idempotency, candidate creation, unique creation, outside-window behavior, missing-sender behavior, and materially different content behavior.
- Repository tests or service-level tests must prove in-memory returns are cloned and mutation-safe after duplicate metadata is added.
- API tests should verify status codes and response body shapes:
  - `201` plus `created_unique`
  - `200` plus `existing_returned`
  - `201` plus `duplicate_candidate_created`
- API tests must preserve existing invalid payload, config `404`, config `409`, and unsupported mutation behavior.
- Prisma integration tests should prove the unique guard persists under PostgreSQL and that candidate metadata survives materialization.
- If a concurrent exact-ID test is added, do not make it flaky against the in-memory repository. Put race-safety assertions under the conditional Prisma/PostgreSQL test or a deterministic repository test.
- E2E should prove a staff user can enter a channel message id, submit once, submit again, and see existing-inquiry feedback without a second row in the inquiry log.
- Tests must not assert against generated database ids except when comparing a returned id to a previously captured id.

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Service, API, and conditional Prisma tests prove same non-empty `channel + channelMessageId` returns the existing inquiry, reports `existing_returned`, uses HTTP `200`, and does not create a second row. |
| AC2 | Service/API tests prove no-ID same sender/channel/normalized-message/received-time-window creates a linked duplicate candidate with reason `duplicate_suspected`, keeps its own message data, and reports `duplicate_candidate_created`. |
| AC3 | Service tests prove materially different content is not suppressed; partial or ambiguous matches may only create non-suppressing candidate metadata and must never merge, overwrite, or silently discard a message. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-1.4-Prevent-Duplicate-Inquiry-Creation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#First-MVP-Slice]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-1-Configurable-Inquiry-Intake-and-Durable-Log]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Inquiry-Capture]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.2-Inquiry-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics-and-stories-review.md#What-Needs-Fixing-Before-Dev]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#State-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/1-3-normalize-inbound-message-metadata.md#Previous-Story-Intelligence]
- [Source: _bmad-output/implementation-artifacts/deferred-work.md]
- [Source: package.json#scripts]
- [Source: package.json#dependencies]
- [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- [External: https://www.prisma.io/docs/orm/prisma-client/queries/transactions]
- [External: https://zod.dev/packages/zod]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- `./node_modules/.bin/vitest run src/server/inquiries/duplicate-detection.test.ts src/server/inquiries/schema.test.ts src/server/inquiries/service.test.ts tests/api/inquiries-route.test.ts tests/integration/inquiry-persistence.test.ts` - passed, 26 tests passed, 2 skipped.
- `./node_modules/.bin/vitest run src/server/inquiries/service.test.ts` - passed, 12 tests passed.
- `./node_modules/.bin/vitest run src/server/inquiries/duplicate-detection.test.ts src/server/inquiries/repository.test.ts src/server/inquiries/service.test.ts tests/api/inquiries-route.test.ts tests/integration/inquiry-persistence.test.ts` - passed, 29 tests passed, 2 skipped.
- `npm run db:generate` - passed.
- `npm run lint` - passed.
- `npm run typecheck` - passed.
- `npm test` - passed, 67 tests passed, 6 skipped.
- `npm run build` - passed.
- `npm run test:e2e` - passed, 2 tests passed.
- `git diff --check` - passed.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Added duplicate-detection policy and typed result contracts for exact idempotency, candidate creation, and unique creation.
- Persisted duplicate metadata on inquiries with a channel/message-id uniqueness guard, self-link for duplicate candidates, and candidate-review indexes.
- Routed capture and inbound creation through a shared duplicate-check path with in-memory and Prisma parity, preserving configuration error behavior and initial statuses.
- Updated API, intake, and inquiry log proof surfaces for duplicate-aware responses and compact duplicate metadata display.
- Added focused unit, API, conditional Prisma, and Playwright coverage for exact duplicates, candidate duplicates, unique cases, and non-suppression boundaries.
- Added pre-review regression coverage for the exact-ID Prisma unique-constraint race fallback.
- Applied all code-review patches: stable new message ids stay unique, mixed sender identity/name retries link correctly, repeated candidates link to the original inquiry, Prisma candidate lookup pages before sender filtering, and the in-memory repository enforces exact-ID uniqueness parity.

### File List

- `prisma/schema.prisma`
- `prisma/migrations/0004_prevent_duplicate_inquiries/migration.sql`
- `src/app/api/inquiries/route.ts`
- `src/app/intake/page.tsx`
- `src/app/inquiries/page.tsx`
- `src/server/inquiries/duplicate-detection.ts`
- `src/server/inquiries/duplicate-detection.test.ts`
- `src/server/inquiries/index.ts`
- `src/server/inquiries/repository.ts`
- `src/server/inquiries/repository.test.ts`
- `src/server/inquiries/schema.ts`
- `src/server/inquiries/schema.test.ts`
- `src/server/inquiries/service.ts`
- `src/server/inquiries/service.test.ts`
- `src/server/inquiries/types.ts`
- `tests/api/inquiries-route.test.ts`
- `tests/e2e/inquiry-capture.spec.ts`
- `tests/integration/inquiry-persistence.test.ts`

## Change Log

- 2026-06-18: Created ready-for-dev story context for Story 1.4.
- 2026-06-18: Implemented duplicate inquiry prevention and moved Story 1.4 to review.
- 2026-06-18: Added pre-review service regression for exact-ID unique-constraint race fallback.
- 2026-06-18: Applied all code-review patches and moved Story 1.4 to done.

## Open Questions

- None blocking. The duplicate candidate window is specified as a named MVP policy constant for this story; a later configuration/admin story can make it business-configurable if product validation requires per-business tuning.
