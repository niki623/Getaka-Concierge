---
baseline_commit: NO_VCS
---

# Story 1.2: Capture a Messenger or Demo Inquiry

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a staff user,
I want Messenger messages or demo sample messages captured into the system,
so that the business can test the intake workflow through the first selected channel while retaining demo fallback.

## Acceptance Criteria

1. Given an active business configuration exists, when a Messenger message is received or staff submits a manual or simulated customer message, then the system creates a durable inquiry record, and the inquiry status is set to `New`.
2. Given staff submits a customer message, when the inquiry is created, then the record stores the original message, source, channel, sender name or identifier if available, received timestamp, processing status, and active business configuration identifier and version, and only information needed for intake, routing, follow-up, and reporting is stored.
3. Given Messenger intake or the selected demo fallback path is available, when a valid customer inquiry is received or entered, then the MVP captures the inquiry reliably, and staff can find the created record in the inquiry log.

## Tasks / Subtasks

- [x] Model durable inquiry persistence. (AC: 1, 2, 3)
  - [x] Update `prisma/schema.prisma` with an `Inquiry` model linked to `BusinessConfigVersion` by `businessConfigVersionId`, while also snapshotting `businessConfigKey` and `businessConfigVersion` on the inquiry row.
  - [x] Add migration SQL under `prisma/migrations/0002_add_inquiries/` or the next generated migration folder.
  - [x] Store a stable inquiry id, source, channel, optional channel message id, optional sender identifier, optional sender name, original message, optional normalized message placeholder, received timestamp, lifecycle status, processing status, created timestamp, updated timestamp, business config version id, and business config key/version snapshot.
  - [x] Set initial status to the exact canonical value `New`.
  - [x] Set initial processing status to the exact value `Pending`.
  - [x] Do not implement duplicate prevention yet; preserve optional channel message id and source data so Story 1.4 can add deterministic and fuzzy duplicate logic.
- [x] Add the inquiry server module. (AC: 1, 2)
  - [x] Create `src/server/inquiries/schema.ts` with Zod schemas for capture input, stored inquiry output, source/channel values, and inquiry status values.
  - [x] Create `src/server/inquiries/repository.ts` with an in-memory repository for local tests/demo fallback and a Prisma repository for persisted runtime.
  - [x] Create `src/server/inquiries/service.ts` with `createInquiryFromCaptureInput`, `listInquiries`, and repository injection for tests.
  - [x] Create `src/server/inquiries/types.ts` and `src/server/inquiries/index.ts` consistent with the existing configuration module pattern.
  - [x] Load the active default business configuration with `getDefaultBusinessConfig` when the capture input does not provide an explicit active config reference.
  - [x] If the input provides `businessConfigKey + businessConfigVersion`, validate that the referenced configuration exists and is active before writing the inquiry.
- [x] Add manual/demo capture and inquiry log API routes. (AC: 1, 2, 3)
  - [x] Add `src/app/api/inquiries/route.ts` with `POST` for validated inquiry creation and `GET` for a read-only inquiry log.
  - [x] Return `400` for invalid capture payloads, `404` for explicit missing business configuration references, and `409` for inactive explicit configs or missing active default config.
  - [x] Return `GET /api/inquiries` results newest first by `receivedAt`, with a stable secondary sort such as `createdAt` or `id`.
  - [x] Do not expose `PUT`, `PATCH`, or `DELETE` handlers in this story.
  - [x] Ensure API handlers call the inquiry service and do not query Prisma directly.
- [x] Add a minimal staff-facing demo intake surface and log. (AC: 1, 3)
  - [x] Add `src/app/intake/page.tsx` for manual/simulated inquiry entry with source/channel, sender name or identifier, received timestamp default, and original message.
  - [x] Add `src/app/inquiries/page.tsx` or an equivalent simple Inquiry Log page that lists created inquiries with sender, channel, source, status, received time, and config reference.
  - [x] Update `src/app/page.tsx` to link to Configuration Reference, Manual/Demo Intake, and Inquiry Log.
  - [x] Keep the UI operational and compact; do not build the full queue, detail view, correction workflow, reporting, AI states, or route decisions in this story.
- [x] Preserve privacy and scope boundaries. (AC: 2)
  - [x] Store only the customer message fields required for intake, routing, follow-up, and reporting.
  - [x] Do not store request headers, cookies, user agent, raw webhook bodies, profile data, or attachment file contents in this story.
  - [x] Add validation max lengths for `originalMessage`, `senderName`, `senderIdentifier`, and `channelMessageId`.
  - [x] If a message mentions files or photos, treat that as message text only; attachment references and document-presence notes are Story 1.3 scope unless a tiny optional placeholder is needed for schema compatibility.
  - [x] Do not perform AI classification, extraction, routing, missing-field detection, duplicate detection, status transitions beyond initial `New`, or customer-facing reply drafting.
- [x] Add focused verification. (AC: 1, 2, 3)
  - [x] Add `src/server/inquiries/schema.test.ts` for valid and invalid capture payloads, status enum, required original message, date parsing, and data-minimization fields.
  - [x] Add `src/server/inquiries/service.test.ts` for default config binding, explicit active config binding, inactive or missing config rejection, missing active default rejection, initial `New` status, initial `Pending` processing status, timestamp default, list ordering, and repository injection.
  - [x] Add `tests/integration/inquiry-persistence.test.ts` to prove Prisma persistence when `TEST_DATABASE_URL` is configured, including config-version FK, key/version snapshot, and stored statuses; skip cleanly when the test database URL is absent.
  - [x] Add `tests/api/inquiries-route.test.ts` proving `POST /api/inquiries` creates schema-valid records, `GET /api/inquiries` returns newest-first records, invalid payloads fail, missing configs return `404`, inactive/default-conflict cases return `409`, and mutation methods other than `POST` are absent.
  - [x] Add `tests/e2e/inquiry-capture.spec.ts` that opens the demo intake page, creates a sample inquiry, and finds it in the inquiry log.
  - [x] Final verification command: `npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` when browser dependencies are available.

### Review Findings

- [x] [Review][Patch] Reject unknown inquiry payload fields so data-minimization validation fails closed. [`src/server/inquiries/schema.ts`:54]
- [x] [Review][Patch] Validate source/channel consistency for Messenger-shaped captures. [`src/server/inquiries/schema.ts`:54]
- [x] [Review][Patch] Resolve inquiry configuration through the established configuration service helpers before writing. [`src/server/inquiries/service.ts`:91]
- [x] [Review][Patch] Do not convert repository or materialization `ZodError`s into client payload `400` responses. [`src/app/api/inquiries/route.ts`:24]
- [x] [Review][Patch] Bound inquiry list reads so the API and log page do not always load the full table. [`src/server/inquiries/repository.ts`:72]
- [x] [Review][Patch] Harden the intake form for invalid local timestamps, failed or non-JSON responses, duplicate submits, and accessible status feedback. [`src/app/intake/page.tsx`:14]
- [x] [Review][Patch] Render the inquiry log original message as a bounded preview instead of full message text. [`src/app/inquiries/page.tsx`:69]
- [x] [Review][Patch] Add route-test cleanup and missing-active-default `409` coverage. [`tests/api/inquiries-route.test.ts`:12]
- [x] [Review][Patch] Preserve parent active/default config state when ensuring an inactive version. [`src/server/configuration/repository.ts`:284]

## Dev Notes

### Current Repository State

- Story 1.1 is complete and marked `done`; it created the Next.js App Router foundation, configuration schema/service/repository, Prisma configuration models, read-only configuration API, and Configuration Reference UI.
- Current installed package versions are Next `16.2.9`, React `latest` resolved by the lockfile, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, and Playwright `1.61.0`.
- `prisma/schema.prisma` currently contains only `BusinessConfig` and `BusinessConfigVersion`. There is no inquiry persistence model yet.
- `src/server/configuration/*` is the established backend module pattern: Zod schema and exported types, repository interface, in-memory repository for non-production fallback/tests, Prisma repository for persisted runtime, service functions with repository injection, and barrel export.
- `src/app/api/configurations/route.ts` is the established API pattern: Route Handler calls the service and returns `NextResponse.json`; it does not query Prisma directly.
- `src/app/page.tsx` currently links only to `/configuration`. This story should add operational links for demo intake and inquiry log.
- Git has no commits yet, so use Story 1.1 file notes and current source files as the implementation precedent.

### Scope Boundaries

- Build the smallest durable capture loop: manual/simulated/Messenger-shaped message in, persisted inquiry out, visible in a simple log.
- Do not build the full intake queue from Story 3.1. The inquiry log can be a simple read-only table/list used to prove capture reliability.
- Do not build production Messenger webhooks, app verification, page tokens, retry handling, or signature validation. A Messenger-shaped source/channel is enough for this story.
- Treat `messenger_webhook` as a captured source value for Messenger-shaped demo/API payloads only. It must not imply Meta webhook verification, token handling, retry handling, signature validation, or production connector readiness.
- Do not implement `InboundMessage` as the final future connector contract unless the chosen implementation needs a tiny internal DTO. Story 1.3 owns reusable inbound-message normalization.
- Do not implement duplicate prevention, fuzzy matching, or silent discard behavior. Story 1.4 owns duplicate prevention.
- Do not implement AI enrichment, category classification, route decisions, missing-field detection, events/audit, staff correction, owner assignment, or reporting.
- Do not add customer-facing commitments, quote drafting, technical advice, procurement promises, installation dates, or service-resolution promises.

### Required Data Contract

Use these names or very close equivalents unless the implementation has a strong reason to differ:

```ts
type InquiryStatus =
  | "New"
  | "Needs Info"
  | "Ready for Review"
  | "Assigned"
  | "In Progress"
  | "Escalated"
  | "Closed";

type InquiryCaptureSource =
  | "manual_entry"
  | "simulated_sample"
  | "messenger_webhook";

type InquiryChannel =
  | "messenger"
  | "demo";

type InquiryProcessingStatus =
  | "Pending";

type CaptureInquiryInput = {
  source: InquiryCaptureSource;
  channel: InquiryChannel;
  channelMessageId?: string;
  senderIdentifier?: string;
  senderName?: string;
  originalMessage: string;
  receivedAt?: string | Date;
  businessConfigKey?: string;
  businessConfigVersion?: string;
};

type InquiryRecord = {
  id: string;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  source: InquiryCaptureSource;
  channel: InquiryChannel;
  channelMessageId: string | null;
  senderIdentifier: string | null;
  senderName: string | null;
  originalMessage: string;
  normalizedMessage: string | null;
  receivedAt: Date;
  status: InquiryStatus;
  processingStatus: InquiryProcessingStatus;
  createdAt: Date;
  updatedAt: Date;
};
```

Implementation requirements:

- `originalMessage` must be trimmed and non-empty.
- `originalMessage` must have a reasonable MVP maximum length, recommended `5000` characters after trimming.
- `senderName`, `senderIdentifier`, and `channelMessageId` must have reasonable MVP maximum lengths, recommended `160` characters each after trimming.
- If `receivedAt` is omitted, default to the server time at capture.
- Store `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion` on every inquiry so later qualification, routing, events, and reports can explain which rules were active.
- Default to `getDefaultBusinessConfig()` when no config reference is supplied; this must mean exactly the active default configuration where `isActive === true` and `isDefault === true`.
- Snapshot the resolved config identity at creation time. Future active/default configuration changes must not rewrite historical inquiry rows or make old inquiries appear to use a newer config.
- Reject explicit config references that are missing, inactive, or not retrievable by `getBusinessConfigVersion`.
- If no active default configuration exists, fail inquiry creation with a deterministic conflict error rather than selecting an arbitrary active config.
- Keep channel/source strings data-oriented. Do not create a Messenger-only core model.
- Keep canonical status value `New` as the persisted initial lifecycle state.
- Keep processing status value `Pending` separate from lifecycle status. It means the message is captured but not yet normalized/enriched/routed; it must not replace `New`.

### Recommended Prisma Shape

The exact field names can vary, but the relation and stored facts must be equivalent:

```prisma
model BusinessConfigVersion {
  id                    String    @id @default(cuid())
  businessConfigKey     String
  businessConfigVersion String
  // existing fields...
  inquiries             Inquiry[]

  @@unique([businessConfigKey, businessConfigVersion])
}

model Inquiry {
  id                    String                @id @default(cuid())
  businessConfigVersionId String
  businessConfigKey     String
  businessConfigVersion String
  source                String
  channel               String
  channelMessageId      String?
  senderIdentifier      String?
  senderName            String?
  originalMessage       String
  normalizedMessage     String?
  receivedAt            DateTime
  status                String                @default("New")
  processingStatus      String                @default("Pending")
  createdAt             DateTime              @default(now())
  updatedAt             DateTime              @updatedAt
  businessConfigVersionRef BusinessConfigVersion @relation(fields: [businessConfigVersionId], references: [id], onDelete: Restrict)

  @@index([businessConfigVersionId])
  @@index([businessConfigKey, businessConfigVersion])
  @@index([status, receivedAt])
  @@index([processingStatus, receivedAt])
  @@index([channel, receivedAt])
  @@index([channel, channelMessageId])
}
```

Notes:

- Do not add a unique duplicate-prevention index in this story. Story 1.4 will decide exact duplicate semantics.
- `businessConfigKey` and `businessConfigVersion` are snapshots copied from the related `BusinessConfigVersion` row at creation time, not derived dynamically for historical reads.
- If Prisma formatting requires a shorter relation field name, choose clarity over matching this snippet exactly.
- Add migration SQL and regenerate Prisma Client as needed.

### API Behavior

- `POST /api/inquiries` accepts the capture payload, validates with Zod, creates an inquiry, and returns the created record with status `201`.
- `GET /api/inquiries` returns a newest-first list for the simple inquiry log.
- Invalid payloads return `400` with a safe error shape that does not expose internals.
- Explicit missing configuration references return `404`.
- Explicit inactive configuration references return `409`.
- Missing active default configuration returns `409`.
- `PUT`, `PATCH`, and `DELETE` are not part of this story.
- Route handlers should use Web `Request`/`Response` APIs or `NextResponse` according to existing style.

### UI Requirements

- The demo/manual intake page should be a compact staff tool, not a marketing page.
- Fields expected on the page: source, channel, sender name or identifier, received timestamp or default, original message, and submit action.
- The inquiry log must show enough columns for staff to find the created record: sender, channel, source, status, received time, business config key/version, and original message preview.
- The inquiry log must sort newest first by `receivedAt`, with a stable secondary sort.
- Status must be shown as text, not color alone.
- Use the existing quiet workbench styling from `/configuration`: restrained borders, white panels, slate text, compact typography, and blue only for primary actions or active navigation.
- Keep sensitive content out of decorative previews, browser titles, and unnecessary notifications.

### Files To Update

Required updates:

```text
prisma/schema.prisma
src/app/page.tsx
```

Expected new files:

```text
prisma/migrations/0002_add_inquiries/migration.sql
src/server/inquiries/schema.ts
src/server/inquiries/repository.ts
src/server/inquiries/service.ts
src/server/inquiries/types.ts
src/server/inquiries/index.ts
src/server/inquiries/schema.test.ts
src/server/inquiries/service.test.ts
src/app/api/inquiries/route.ts
src/app/intake/page.tsx
src/app/inquiries/page.tsx
tests/api/inquiries-route.test.ts
tests/e2e/inquiry-capture.spec.ts
```

Optional if the implementation needs it:

```text
tests/integration/inquiry-persistence.test.ts
```

### Existing Files To Preserve

- `src/server/configuration/service.ts`: use `getDefaultBusinessConfig`, `getBusinessConfigVersion`, and repository injection patterns; do not change configuration selection semantics.
- `src/server/configuration/repository.ts`: do not weaken the production `DATABASE_URL` guard or the in-memory fallback used for non-production tests.
- `src/server/configuration/schema.ts`: do not add inquiry categories, status, or route enums here. Inquiry capture belongs in `src/server/inquiries`.
- `src/app/configuration/page.tsx`: keep the read-only Configuration Reference surface intact.
- `src/app/api/configurations/route.ts`: keep it read-only.

### Previous Story Intelligence

- Story 1.1 established `generic-operations-demo@1.0.0` as the active default and `home-services-demo@1.0.0` as a second active non-default configuration.
- Later inquiry records must reference stable config key/version values, not generated database ids.
- Configuration versions are append-only; do not mutate configuration payloads while implementing inquiry capture.
- The in-memory repository returns cloned payloads to prevent accidental mutation; mirror that defensive habit for inquiry repository outputs.
- Database-backed tests should run when `TEST_DATABASE_URL` is configured and skip cleanly when it is absent.
- Existing final verification used `npm run build`, where the build script runs `next build --webpack`.

### Architecture Compliance

- Keep the MVP as one TypeScript Next.js application with modular backend code under `src/server/*`.
- Keep the module boundary clear: configuration module loads business rules; inquiries module owns durable capture and inquiry records.
- Use Prisma/PostgreSQL for the persistent path. Non-production in-memory fallback is acceptable for local demo/test parity, but production must not silently lose inquiry data.
- Use Zod for API payload validation and type inference.
- Use synchronous processing. No BullMQ, Redis, background jobs, or external connector infrastructure in this story.
- Treat customer, contact, site, document, and project information as sensitive.
- Capture only the intake facts this story needs. Avoid raw webhook body storage unless a future real connector story explicitly adds it with verification and retention rules.

### Latest Technical Notes

- Next.js Route Handlers in `route.ts` support standard HTTP methods including `GET` and `POST`; keep inquiry API logic in the route file but delegate domain behavior to services. [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- Prisma models represent application-domain entities in `schema.prisma`; use a new model and migration rather than ad hoc JSON storage for inquiries. [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- Prisma Migrate adds additional migrations with `prisma migrate dev --name ...`; commit the migration SQL with the schema change. [External: https://www.prisma.io/docs/orm/prisma-migrate/getting-started]
- Zod 4 is stable and supports TypeScript-first validation with static inference; keep `strict` TypeScript mode intact. [External: https://zod.dev/]
- Vitest is already configured through `vitest.config.ts`; keep unit and API tests under `src/**/*.test.ts` or `tests/**/*.test.ts` and run with `vitest run`. [External: https://vitest.dev/guide/]
- Playwright is already configured for Chromium against `http://127.0.0.1:3000`; use it for the intake-to-log smoke path. [External: https://playwright.dev/docs/intro]

### Testing Requirements

- Test in-memory repository/service behavior without needing a hosted database.
- Test Prisma repository behavior conditionally with `TEST_DATABASE_URL`, following the configuration integration-test style.
- Test that inquiry config identity is a creation-time snapshot: if the active default later changes, previously created inquiries keep their original `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion`.
- Tests must prove every created inquiry stores `businessConfigKey` and `businessConfigVersion`.
- Tests must prove the initial status is exactly `New`.
- Tests must prove the initial processing status is exactly `Pending`.
- Tests must prove invalid or empty original messages are rejected.
- Tests must reject whitespace-only `originalMessage`.
- Tests must reject invalid `source`, invalid `channel`, invalid `receivedAt`, missing explicit config, inactive explicit config, and missing active default config.
- Tests must prove `receivedAt` defaults to server time when omitted.
- Tests must prove API route handlers do not expose unsupported mutation methods.
- Tests must not assert against generated database ids.
- E2E smoke should prove staff can create a demo inquiry and find it in the inquiry log. It does not need to prove full queue/detail behavior.

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Service and API tests create an inquiry through manual/simulated/Messenger-shaped input and assert persisted status `New` plus processing status `Pending`; Prisma test covers durable storage when `TEST_DATABASE_URL` exists. |
| AC2 | Schema/service tests assert stored original message, source, channel, sender name or identifier when supplied, received timestamp, status, processing status, business config version id, and business config key/version snapshot; tests reject unneeded or invalid payload shape. |
| AC3 | API and Playwright tests create a valid inquiry and verify it appears newest-first in the inquiry log with sender/channel/status/config reference/message excerpt. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-1.2-Capture-a-Messenger-or-Demo-Inquiry]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-1-Configurable-Inquiry-Intake-and-Durable-Log]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#First-MVP-Slice]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Inquiry-Capture]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#MVP-Product-Surface]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Non-Functional-Requirements]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.1-Channel-Adapter-Demo-Intake]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.2-Inquiry-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#6-Domain-Model]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Information-Architecture]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Brand-Style]
- [Source: _bmad-output/implementation-artifacts/1-1-seed-a-generic-business-configuration.md#Previous-Story-Intelligence]
- [Source: package.json#dependencies]
- [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- [External: https://www.prisma.io/docs/orm/prisma-migrate/getting-started]
- [External: https://zod.dev/]
- [External: https://vitest.dev/guide/]
- [External: https://playwright.dev/docs/intro]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- Red phase: targeted Vitest suite failed before implementation because inquiry modules and route handlers did not exist.
- `npm run db:generate` passed after adding the `Inquiry` Prisma model and migration; Prisma emitted the existing non-blocking `package.json#prisma` deprecation warning.
- Targeted inquiry tests passed after implementation: `3 passed | 1 skipped`, `12 passed | 1 skipped`; DB-backed persistence test skipped cleanly without `TEST_DATABASE_URL`.
- `npm run lint` initially caught an unused service import; fixed and reran successfully.
- `npm run typecheck` initially caught a type-only re-export issue in inquiry types; fixed and reran successfully.
- `npm test` passed for the full suite: `7 passed | 1 skipped`, `39 passed | 4 skipped`.
- `npm run build` passed with `next build --webpack`.
- `npm run test:e2e` surfaced two implementation bugs, then passed after fixing async form reset and sharing the non-production fallback inquiry repository across route/page module instances.
- Code review patch pass completed; `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` passed. `npm run typecheck` initially hit stale duplicate generated `.next/types/* 2.ts` files; removing those generated copies restored a clean typecheck.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Implemented durable inquiry persistence with Prisma `Inquiry` records linked to config versions and snapshotting config key/version.
- Added the inquiry server module with Zod schemas, repository implementations, service-level config binding, validation errors, and test injection hooks.
- Added `GET`/`POST /api/inquiries` using the service layer with the required `400`/`404`/`409` error behavior and no unsupported mutation handlers.
- Added compact staff-facing `/intake` and `/inquiries` pages, plus home-page links to configuration, intake, and inquiry log.
- Preserved scope boundaries: no duplicate prevention, AI enrichment, routing, missing-field detection, webhook verification, raw headers/bodies, attachments, or status transitions beyond initial creation values.
- Added schema, service, API, conditional Prisma integration, and Playwright smoke coverage for Story 1.2.
- Applied code review fixes for strict payload validation, Messenger source/channel consistency, configuration service lookup semantics, bounded inquiry reads, safer intake UI feedback, message previews, test dependency cleanup, route-level default-conflict coverage, and inactive-version parent pointer preservation.

### File List

- `_bmad-output/implementation-artifacts/1-2-capture-a-messenger-or-demo-inquiry.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `prisma/migrations/0002_add_inquiries/migration.sql`
- `prisma/schema.prisma`
- `src/app/api/inquiries/route.ts`
- `src/app/inquiries/page.tsx`
- `src/app/intake/page.tsx`
- `src/app/page.tsx`
- `src/server/configuration/repository.ts`
- `src/server/configuration/types.ts`
- `src/server/inquiries/index.ts`
- `src/server/inquiries/repository.ts`
- `src/server/inquiries/schema.test.ts`
- `src/server/inquiries/schema.ts`
- `src/server/inquiries/service.test.ts`
- `src/server/inquiries/service.ts`
- `src/server/inquiries/types.ts`
- `tests/api/inquiries-route.test.ts`
- `tests/e2e/inquiry-capture.spec.ts`
- `tests/integration/configuration-seed.test.ts`
- `tests/integration/inquiry-persistence.test.ts`

## Change Log

- 2026-06-17: Created ready-for-dev story context for Story 1.2.
- 2026-06-17: Applied Party Mode clarifications for Messenger placeholder scope, config FK plus key/version snapshot, `Pending` processing status, API error codes, newest-first log behavior, validation limits, and negative-path tests.
- 2026-06-17: Implemented Story 1.2 inquiry capture, persistence, API, demo intake UI, inquiry log, and verification coverage; moved story to review.
- 2026-06-17: Applied code review patches, reran verification, and moved story to done.

## Open Questions

- The first production channel is still unverified; this story should support Messenger-shaped data and demo/manual fallback without implementing a production Messenger connector.
- Attachment handling remains reference-only or deferred; Story 1.3 should decide exact attachment-reference shape if needed.
