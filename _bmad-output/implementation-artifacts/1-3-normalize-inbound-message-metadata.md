---
baseline_commit: NO_VCS
---

# Story 1.3: Normalize Inbound Message Metadata

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a product team member,
I want captured messages normalized into a common inbound-message shape,
so that future channel connectors can reuse the same intake pipeline.

## Acceptance Criteria

1. Given a message is received through Messenger or entered through the manual or simulated intake path, when the system normalizes it, then it produces a common inbound-message shape containing source channel, sender identifier, sender name if available, original message, normalized message, received timestamp, and attachment references if present, and the inquiry service can create an inquiry from that normalized shape.
2. Given a future connector maps Viber, email, website forms, web chat, or phone-call notes into the same normalized shape, when `createInquiryFromInboundMessage` receives that shape, then inquiry creation accepts only the connector-neutral `InboundMessage` contract, does not branch on connector-specific values, and keeps connector-specific metadata optional and isolated from core inquiry fields.
3. Given a message references photos, documents, screenshots, forms, drawings, site details, equipment lists, or other attachments, when file storage is not enabled, then the system records attachment references or document-presence notes only, and the system does not imply that file contents were processed.

## Tasks / Subtasks

- [x] Define the reusable inbound-message contract. (AC: 1, 2, 3)
  - [x] Add a focused inquiry-module file such as `src/server/inquiries/inbound-message.ts` or `src/server/inquiries/normalization.ts` for `InboundMessage`, attachment-reference schemas, and normalization helpers.
  - [x] Keep Story 1.2 capture payload compatibility for `manual_entry`, `simulated_sample`, `messenger_webhook`, `demo`, and `messenger`.
  - [x] Define inbound-message source/channel schemas that include current values plus future-shaped connector values needed for contract tests, without building those production connectors.
  - [x] Clarify field ownership in code: `source` remains the capture source, `channel` remains the normalized product channel used by inquiry logic, `channelMessageId` remains optional connector metadata, and future connector metadata must not become arbitrary top-level fields.
  - [x] Add a strict `attachmentReferenceInputSchema` with bounded text fields and no file-content fields.
  - [x] Add an `inboundMessageSchema` that includes source, channel, optional channel message id, optional sender identifier, optional sender name, original message, normalized message, received timestamp, optional attachment references, and optional config key/version.
  - [x] Export the new schemas and types through `src/server/inquiries/index.ts` and `src/server/inquiries/types.ts`.
- [x] Normalize capture input before inquiry creation. (AC: 1, 2)
  - [x] Make `createInquiryFromCaptureInput` parse the current capture payload, convert it to an `InboundMessage`, resolve the business configuration, and pass a connector-neutral repository input to `InquiryRepository.create`.
  - [x] Add a `createInquiryFromInboundMessage` service helper so future connector stories can call the normalized path directly without reusing manual-form parsing.
  - [x] Ensure `createInquiryFromInboundMessage` accepts only the normalized `InboundMessage` shape and does not branch on manual, Messenger, Viber, email, web-form, web-chat, or phone-note source/channel values.
  - [x] Store `normalizedMessage` for every newly created inquiry; existing rows with `null` can remain valid.
  - [x] Make timestamp ownership explicit: connectors or manual/demo intake may provide `receivedAt`; if omitted, the service sets it once at normalization time using server time.
  - [x] Preserve Story 1.2 semantics exactly: default active config lookup, explicit active config validation, initial status `New`, processing status `Pending`, newest-first list ordering, safe `400`/`404`/`409` API errors, and no `PUT`/`PATCH`/`DELETE`.
  - [x] Keep source/channel consistency checks; `messenger_webhook` still requires `messenger`.
- [x] Persist reference-only attachment metadata. (AC: 1, 3)
  - [x] Update `prisma/schema.prisma` with an `AttachmentReference` model linked to `Inquiry`, and add the matching migration under the next migration folder such as `prisma/migrations/0003_add_inbound_message_metadata/`.
  - [x] Store only reference metadata: type, label or filename if supplied, external URL if supplied, notes, source metadata if tightly validated, `contentProcessed` or equivalent `false` flag, and timestamps.
  - [x] Make `AttachmentReference` ownership one-to-one with its inquiry: each reference belongs to exactly one inquiry, no uniqueness or dedupe behavior is inferred from `externalUrl`, `channelMessageId`, label, or type.
  - [x] Keep `contentProcessed` server-controlled and always `false` in this story; reject or ignore any client attempt to set it to `true`.
  - [x] Do not store uploaded files, base64 content, raw binary data, raw webhook payloads, request headers, cookies, user-agent values, or unbounded connector blobs.
  - [x] Materialize `InquiryRecord` with `attachmentReferences: AttachmentReferenceRecord[]` so API, UI, tests, and future duplicate logic have one shape.
  - [x] Use Prisma relations or nested creates for durable persistence; the in-memory repository must deep-copy attachment data like it does inquiry records.
- [x] Extend the current API and staff-facing proof surfaces. (AC: 1, 3)
  - [x] Extend `POST /api/inquiries` to accept optional `attachmentReferences` through the service layer.
  - [x] Keep `GET /api/inquiries` read-only and newest-first, returning attachment-reference metadata with each inquiry.
  - [x] Add optional attachment/document-presence fields to `src/app/intake/page.tsx`; use copy like `Attachment noted`, `Document mentioned`, `Reference only`, or `File contents not available`.
  - [x] Do not add a file picker, upload button, drag/drop zone, `view file` action, or any UI that implies files were uploaded, stored, parsed, scanned, OCRed, or made available.
  - [x] Update `src/app/inquiries/page.tsx` to show attachment count or labels and a low-drama reference-only indicator without turning the log into the full Story 3.1 queue.
  - [x] Render empty attachment states cleanly; do not show alarming copy such as `none processed` when no attachment was mentioned.
  - [x] Keep the existing compact staff workbench styling and home-page navigation intact.
- [x] Preserve privacy, scope, and future-connector boundaries. (AC: 2, 3)
  - [x] Do not build production Messenger webhook verification, Viber/email/web-chat connectors, OAuth tokens, retry queues, signature validation, or background jobs.
  - [x] Do not implement duplicate prevention; Story 1.4 owns exact channel-message duplicates and fuzzy duplicate candidates. Story 1.3 may store `channelMessageId`, but must not add uniqueness constraints or reject repeated messages.
  - [x] Do not implement AI enrichment, category classification, route decisions, missing-field evaluation, status transitions beyond `New`, audit events, corrections, owner assignment, reporting, uploads, or customer reply drafting.
  - [x] Keep connector-specific metadata optional and isolated from core inquiry creation. Future connectors must map into `InboundMessage` before calling the inquiry service.
- [x] Add focused verification. (AC: 1, 2, 3)
  - [x] Add schema tests for inbound-message normalization, attachment-reference validation, source/channel consistency, strict unknown-field rejection, invalid dates, and attempted client-supplied `contentProcessed: true`.
  - [x] Add service tests proving `createInquiryFromCaptureInput` and `createInquiryFromInboundMessage` create equivalent inquiry records while preserving config snapshots, `New`, `Pending`, and normalized message text.
  - [x] Add table-driven connector-neutral fixtures for current manual/simulated/Messenger-shaped input plus future-shaped Viber, email, website-form, web-chat, and phone-call-note examples; each fixture must enter inquiry creation through the same `InboundMessage` helper without connector-specific branches.
  - [x] Add normalization tests proving the implementation preserves case, punctuation, phone numbers, emails, URLs, and multilingual text while applying NFC, line-ending normalization, trim, and repeated-whitespace collapse.
  - [x] Add repository tests or service-level assertions proving in-memory attachment data is cloned and cannot be mutated after reads.
  - [x] Extend API tests to cover optional attachment references, safe rejection of invalid attachment payloads, and continued absence of unsupported mutation handlers.
  - [x] Add regression coverage proving repeated `channelMessageId` values are still accepted in Story 1.3; duplicate prevention belongs to Story 1.4.
  - [x] Extend the conditional Prisma integration test to prove `AttachmentReference` rows persist with the inquiry and are returned through materialization when `TEST_DATABASE_URL` exists.
  - [x] Extend the Playwright smoke test to create a demo inquiry with an attachment/document note and find the reference-only indicator in the inquiry log.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` when browser dependencies are available.

### Review Findings

- [x] [Review][Patch] Validate direct inbound `normalizedMessage` deterministically [src/server/inquiries/inbound-message.ts:102]
- [x] [Review][Patch] Add excessive attachment count rejection coverage [src/server/inquiries/inbound-message.test.ts:85]
- [x] [Review][Patch] Ignore whitespace-only attachment UI fields [src/app/intake/page.tsx:67]
- [x] [Review][Patch] Treat whitespace-only attachment URLs as absent [src/server/inquiries/inbound-message.ts:55]
- [x] [Review][Defer] Add staff access controls before exposing inquiry data [src/app/api/inquiries/route.ts:10] — deferred, pre-existing
- [x] [Review][Defer] Add request-size and rate-abuse protection around inquiry API [src/app/api/inquiries/route.ts:18] — deferred, pre-existing
- [x] [Review][Defer] Guard destructive PostgreSQL integration tests against non-test databases [tests/integration/inquiry-persistence.test.ts:28] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Story 1.1 is complete and seeded `generic-operations-demo@1.0.0` as the active default configuration and `home-services-demo@1.0.0` as a second active non-default configuration.
- Story 1.2 is complete and added durable inquiry capture through `src/server/inquiries`, `POST /api/inquiries`, `GET /api/inquiries`, `/intake`, `/inquiries`, Prisma `Inquiry`, and `prisma/migrations/0002_add_inquiries/migration.sql`.
- Current installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `6.0.3`.
- Git has no commits yet (`git log -5 --oneline` fails because `main` has no commits), so use Story 1.2's File List and the live source files as the implementation baseline.
- No `project-context.md` exists in the checkout; use the planning artifacts and prior story files as project context.

### Existing Inquiry Module Baseline

- `src/server/inquiries/schema.ts` currently defines strict `captureInquiryInputSchema`, `inquiryRecordSchema`, source/channel enums, max lengths, date parsing, and `validateSourceChannelPair`.
- `src/server/inquiries/service.ts` currently validates capture input, resolves the active/default or explicit business configuration through the configuration service, and calls the repository with config FK plus key/version snapshot.
- `src/server/inquiries/repository.ts` currently has `InMemoryInquiryRepository`, `PrismaInquiryRepository`, `INQUIRY_LIST_LIMIT = 100`, newest-first ordering, and cloned in-memory returns. Both repositories currently set `normalizedMessage: null`.
- `prisma/schema.prisma` currently has `BusinessConfig`, `BusinessConfigVersion`, and `Inquiry`. `Inquiry` already has nullable `normalizedMessage`, but no attachment-reference relation.
- `src/app/api/inquiries/route.ts` exposes only `GET` and `POST`; handlers delegate to the inquiry service and map validation/config errors to safe client responses.
- `/intake` currently posts source, channel, sender name, sender identifier, optional received timestamp, and original message. `/inquiries` currently renders sender, channel, source, status, processing status, received time, config reference, and original message preview.

### Required Inbound Message Contract

Use this shape or a very close equivalent. Keep names stable unless an implementation detail makes a different local name clearly better:

```ts
type InboundMessageSource =
  | InquiryCaptureSource
  | "viber_adapter"
  | "email_adapter"
  | "website_form"
  | "web_chat"
  | "phone_call_note";

type InboundMessageChannel =
  | InquiryChannel
  | "viber"
  | "email"
  | "website_form"
  | "web_chat"
  | "phone_call_note";

type AttachmentReferenceInput = {
  type:
    | "photo"
    | "document"
    | "screenshot"
    | "form"
    | "drawing"
    | "site_detail"
    | "equipment_list"
    | "other";
  label?: string;
  externalUrl?: string;
  notes?: string;
};

type AttachmentReferenceRecord = AttachmentReferenceInput & {
  id: string;
  inquiryId: string;
  contentProcessed: false;
  createdAt: Date;
};

type InboundMessage = {
  /**
   * Capture source: how this normalized message entered the system
   * (manual entry, simulated sample, Messenger-shaped payload, or future adapter source).
   */
  source: InboundMessageSource;
  /**
   * Product channel used by inquiry logic. Future adapters map into this field before
   * calling the inquiry service; the inquiry service must not contain connector branches.
   */
  channel: InboundMessageChannel;
  channelMessageId?: string;
  senderIdentifier?: string;
  senderName?: string;
  originalMessage: string;
  normalizedMessage: string;
  receivedAt: Date;
  attachmentReferences: AttachmentReferenceInput[];
  businessConfigKey?: string;
  businessConfigVersion?: string;
};
```

Implementation requirements:

- `originalMessage` remains the customer-visible/raw text after existing trim validation. Do not rewrite it beyond the existing Story 1.2 trimming behavior.
- `normalizedMessage` should be deterministic and safe for downstream duplicate checks: recommended rules are Unicode NFC normalization, line-ending normalization, trim, and collapse repeated whitespace to a single space.
- Do not lower-case, translate, summarize, redact, classify, or remove punctuation in `normalizedMessage`; those choices would affect meaning and belong to later qualification or duplicate-policy work.
- Persist `originalMessage` and `normalizedMessage` separately. Do not change the meaning of `originalMessage`.
- `normalizedMessage` must be non-empty and must respect the existing `ORIGINAL_MESSAGE_MAX_LENGTH`.
- If `originalMessage` trims to empty, reject the capture even when attachment references are present. A reference-only attachment note can supplement a message, but it does not replace a customer message in this story.
- `receivedAt` is the event timestamp supplied by the connector/manual form when available. If absent, the service sets it once using server time during normalization. Store and return it as an absolute `Date`.
- `senderIdentifier` and `senderName` remain optional because manual/demo and future phone-note inputs may not have stable external sender IDs. The UI must continue to render `Unknown sender` or equivalent clean fallback copy when both are absent.
- Attachment reference text fields must be trimmed and bounded. Recommended max lengths: `label` 240, `externalUrl` 500, `notes` 1000, with a list maximum of 10 references per inquiry for the MVP.
- If `externalUrl` is present, validate it as a URL. Do not fetch it, parse it, download it, or claim the referenced file was processed.
- `contentProcessed` is server-owned and always `false` in this story. Client payloads must not be able to mark file contents as processed.
- Each attachment reference belongs to exactly one inquiry. Do not infer duplicate behavior from attachment metadata.
- Unknown payload fields remain rejected. Do not reintroduce permissive raw payload storage.
- Do not add `connectorMetadata` unless an implementation truly needs it. If added, it must be optional, tightly bounded by Zod, and ignored by core inquiry fields unless explicitly mapped into the normalized contract.

### Recommended Prisma Shape

The exact field names may vary, but the relation and stored facts must be equivalent:

```prisma
model Inquiry {
  id                       String                @id @default(cuid())
  businessConfigVersionId  String
  businessConfigKey        String
  businessConfigVersion    String
  source                   String
  channel                  String
  channelMessageId         String?
  senderIdentifier         String?
  senderName               String?
  originalMessage          String
  normalizedMessage        String?
  receivedAt               DateTime
  status                   String                @default("New")
  processingStatus         String                @default("Pending")
  createdAt                DateTime              @default(now())
  updatedAt                DateTime              @updatedAt
  businessConfigVersionRef BusinessConfigVersion @relation(fields: [businessConfigVersionId], references: [id], onDelete: Restrict)
  attachmentReferences     AttachmentReference[]

  @@index([businessConfigVersionId])
  @@index([businessConfigKey, businessConfigVersion])
  @@index([status, receivedAt])
  @@index([processingStatus, receivedAt])
  @@index([channel, receivedAt])
  @@index([channel, channelMessageId])
}

model AttachmentReference {
  id                   String   @id @default(cuid())
  inquiryId            String
  type                 String
  label                String?
  externalUrl          String?
  notes                String?
  contentProcessed     Boolean  @default(false)
  createdAt            DateTime @default(now())
  inquiry              Inquiry  @relation(fields: [inquiryId], references: [id], onDelete: Cascade)

  @@index([inquiryId])
  @@index([type])
}
```

Notes:

- Use a relational model rather than stuffing attachment references into `Inquiry.normalizedMessage` or unvalidated raw JSON. The architecture already names `AttachmentReference` as a domain model.
- If you choose a `Json` field for tightly bounded source metadata, validate it with Zod before persistence and keep it optional. Do not use JSON to bypass schema design.
- Existing Story 1.2 inquiry rows may have `normalizedMessage = null`; the migration must not fail on those rows. New Story 1.3-created rows should always store `normalizedMessage`.
- Do not add a unique index for `channelMessageId`, `externalUrl`, attachment label, or normalized content in this story. Duplicate semantics are Story 1.4 scope.
- Add a migration SQL file and regenerate Prisma Client.

### API Behavior

- `POST /api/inquiries` accepts the existing capture payload plus optional `attachmentReferences`.
- `POST /api/inquiries` returns the created inquiry with `normalizedMessage` and `attachmentReferences`.
- Invalid attachment references return `400` through the existing `InquiryValidationError` path.
- Explicit missing config remains `404`; inactive explicit config and missing active default remain `409`.
- `GET /api/inquiries` returns newest-first inquiries with attachment references. Keep list reads bounded by `INQUIRY_LIST_LIMIT`.
- Unsupported mutation methods remain absent.

### UI Requirements

- `/intake` should let staff add reference-only attachment/document information without uploading files.
- Accepting a single note/label is enough for MVP if the schema/API supports an array internally.
- The UI must not imply file upload, OCR, parsing, image review, file availability, or content processing.
- Use consistent vocabulary: `Attachment references` in technical/schema contexts and `Attachments noted` or `Document mentioned` in staff-facing UI.
- `/inquiries` should show attachment metadata compactly, such as `1 noted: photo - site image mentioned` plus `Reference only` or `File contents not available`.
- Do not show `contentProcessed` as a raw technical flag to staff.
- Keep `normalizedMessage` out of the normal staff-facing list unless an admin/debug view is intentionally added; staff need the readable original message in this story.
- Keep status and processing values as text, not color alone.
- Do not build the full queue/detail UI from Epic 3 in this story.

### Files To Update

Required updates:

```text
prisma/schema.prisma
src/server/inquiries/schema.ts
src/server/inquiries/service.ts
src/server/inquiries/repository.ts
src/server/inquiries/types.ts
src/server/inquiries/index.ts
src/app/api/inquiries/route.ts
src/app/intake/page.tsx
src/app/inquiries/page.tsx
src/server/inquiries/schema.test.ts
src/server/inquiries/service.test.ts
tests/api/inquiries-route.test.ts
tests/integration/inquiry-persistence.test.ts
tests/e2e/inquiry-capture.spec.ts
```

Expected new files:

```text
prisma/migrations/0003_add_inbound_message_metadata/migration.sql
src/server/inquiries/inbound-message.ts
```

Optional if the implementation keeps normalization tests separate:

```text
src/server/inquiries/inbound-message.test.ts
```

### Existing Files To Preserve

- `src/server/configuration/*`: continue using `getDefaultBusinessConfig`, `getBusinessConfigVersion`, repository injection patterns, active/default semantics, append-only config versions, and the production `DATABASE_URL` guard.
- `src/server/inquiries/service.ts`: preserve existing configuration resolution and error class behavior while adding the normalized path.
- `src/server/inquiries/repository.ts`: preserve newest-first list ordering, bounded reads, production persistence guard, and defensive cloning.
- `src/app/api/configurations/route.ts` and `src/app/configuration/page.tsx`: keep the configuration reference surface read-only.
- `src/app/page.tsx`: keep the existing links unless a small label update is needed for attachment-note visibility.

### Previous Story Intelligence

- Story 1.2 deliberately did not implement the final `InboundMessage` contract; this story owns that reusable boundary.
- Story 1.2 preserved `channelMessageId` and source data so Story 1.4 can add deterministic duplicate logic. Do not add uniqueness constraints yet.
- Story 1.2 established that `messenger_webhook` is only a Messenger-shaped demo/API payload value, not production webhook readiness.
- Story 1.2 review patches tightened strict payload validation, Messenger source/channel consistency, service-layer config lookup, bounded reads, safe intake UI feedback, message previews, route test cleanup, missing-active-default `409` coverage, and inactive-version parent pointer preservation. Do not regress these fixes.
- Database-backed tests should skip cleanly when `TEST_DATABASE_URL` is absent.
- The build script already runs `next build --webpack`; use `npm run build` rather than calling `next build` directly.

### Architecture Compliance

- Keep one TypeScript Next.js App Router application with modular backend code under `src/server/*`.
- Keep capture and normalization in the inquiry module. Do not put inquiry or attachment DTOs in the configuration module.
- Use Prisma/PostgreSQL for persisted runtime and in-memory fallback for tests/local non-production parity.
- Use Zod for runtime validation and type inference.
- Keep synchronous processing. No queues, Redis, worker processes, or production connector infrastructure.
- Treat customer, contact, site, document, and project information as sensitive.
- Store only information needed for intake, routing, follow-up, and reporting.
- Attachment references are not attachment contents.

### Latest Technical Notes

- Next.js Route Handlers still support exporting HTTP method functions such as `GET` and `POST` from `route.ts`; keep API logic in the route handler while delegating domain behavior to services. [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- Prisma models represent application-domain entities and map to database tables in relational databases; adding `AttachmentReference` as a model with a relation is consistent with Prisma's data-model guidance. [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- Prisma relations use relation fields plus scalar foreign keys; model `Inquiry` to `AttachmentReference` as one-to-many rather than denormalizing reference rows into message text. [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/relations]
- Prisma Migrate is the expected way to keep schema and migration history in sync; commit the new migration SQL with the Prisma schema change. [External: https://www.prisma.io/docs/orm/prisma-migrate/getting-started]
- Prisma `Json` fields are useful for inconsistent imported structures, but if used here they must be tightly validated and not become raw connector payload storage. [External: https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types/working-with-json-fields]
- Zod 4 is stable and maps schemas to TypeScript types; preserve strict object validation and avoid broad refactors just to chase syntax style. [External: https://zod.dev/packages/zod]

### Testing Requirements

- Tests must prove `normalizedMessage` is stored for new inquiries and is derived deterministically from original text.
- Tests must prove original message text remains available separately from normalized text.
- Tests must prove future connector-shaped input can call `createInquiryFromInboundMessage` without duplicating manual-form parsing or adding connector-specific branches in the inquiry service.
- Tests must include fixture rows for current manual/simulated/Messenger-shaped inputs plus future-shaped Viber, email, website-form, web-chat, and phone-call-note inputs. Future fixtures may be synthetic; their purpose is to protect the connector-neutral boundary.
- Tests must prove attachment references persist and are returned through service/API list reads.
- Tests must prove reference-only attachments do not claim file contents were processed.
- Tests must reject unknown payload keys, invalid attachment types, oversized attachment fields, invalid URLs, invalid dates, invalid source/channel pairs, empty original messages, excessive attachment counts, and attempted client-owned `contentProcessed: true`.
- Tests must prove duplicate-looking messages with the same `channelMessageId` are still accepted in Story 1.3.
- Tests must prove `receivedAt` behavior for explicit timestamps and omitted timestamps; use explicit timestamps in most tests for determinism.
- Tests must prove sender identity is optional and does not create broken UI or invalid stored records.
- Tests must preserve Story 1.2 config binding and snapshot behavior.
- Tests must not assert against generated database ids.
- E2E smoke should prove a staff user can enter an attachment/document note and see it in the inquiry log.

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Schema/service/API tests create inquiries through current capture input and assert a populated `InboundMessage` path, `normalizedMessage`, received timestamp, source/channel/sender fields, config snapshot, and attachment references when supplied. |
| AC2 | Service tests call `createInquiryFromInboundMessage` directly with connector-neutral fixture payloads for current and future-shaped channels, proving inquiry creation accepts the same normalized contract and does not branch on connector-specific logic. |
| AC3 | Schema, service, API, integration, and e2e tests prove attachment references/document notes are stored and displayed as reference-only, with file contents not uploaded, available, parsed, or processed. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-1.3-Normalize-Inbound-Message-Metadata]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-1-Configurable-Inquiry-Intake-and-Durable-Log]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#First-MVP-Slice]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Inquiry-Capture]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#MVP-Product-Surface]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.1-Channel-Adapter-Demo-Intake]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.2-Inquiry-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#6-Domain-Model]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Original-message-panel]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Brand-Style]
- [Source: _bmad-output/implementation-artifacts/1-2-capture-a-messenger-or-demo-inquiry.md#Previous-Story-Intelligence]
- [Source: package.json#scripts]
- [Source: package.json#dependencies]
- [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/models]
- [External: https://www.prisma.io/docs/orm/prisma-schema/data-model/relations]
- [External: https://www.prisma.io/docs/orm/prisma-migrate/getting-started]
- [External: https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types/working-with-json-fields]
- [External: https://zod.dev/packages/zod]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- Existing Story 1.3 implementation files were present in the worktree at activation while the story checklist was still unchecked; validated the live source against story ACs before marking tasks complete.
- Initial `npm test` passed: 8 test files passed, 1 conditional Postgres test file skipped; 48 tests passed, 5 skipped.
- `npm run db:generate` passed; Prisma emitted the existing non-blocking `package.json#prisma` deprecation warning.
- `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` passed for the full verification command.
- Initial `npm run test:e2e` exposed a brittle inquiry smoke test around reused dev-server state and unscoped row assertions; patched `tests/e2e/inquiry-capture.spec.ts` to wait for the POST response and assert against a unique created row.
- Final `npm run test:e2e` passed: 2 browser tests passed.
- Code review patches passed: focused Vitest packet, `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.

### Implementation Plan

- Keep the reusable inbound-message boundary inside `src/server/inquiries`, with Zod schemas owning strict capture, normalized message, future-shaped source/channel, and reference-only attachment validation.
- Route all inquiry creation through `createInquiryFromInboundMessage` after current capture payloads are normalized, so future connector stories can reuse the same service path without connector-specific branches.
- Persist attachment references as child rows owned by a single inquiry, with `contentProcessed` server-controlled and always `false` for this story.
- Expose attachment references through the existing API and compact staff UI without adding upload, parsing, duplicate-prevention, qualification, routing, or queue behavior.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Implemented and verified the reusable `InboundMessage` contract with current capture sources plus future-shaped connector values.
- Normalized capture input before inquiry creation, stored `normalizedMessage` for new rows, preserved original message text separately, and kept Story 1.2 config/status/error semantics.
- Added durable `AttachmentReference` persistence and in-memory defensive cloning while keeping attachment handling reference-only.
- Extended `POST`/`GET /api/inquiries`, `/intake`, and `/inquiries` so attachment/document notes round-trip without implying uploads or file processing.
- Added schema, service, API, conditional Prisma integration, and Playwright coverage for normalization, connector-neutral creation, attachment validation/persistence/display, and duplicate-looking channel message ids.
- Hardened the Playwright inquiry smoke test to wait for the create response and assert against the unique row it creates, avoiding reused-dev-server false failures.
- Applied code review fixes for deterministic direct inbound normalization, excessive attachment-count rejection coverage, whitespace-only attachment UI input handling, and blank attachment URL normalization.

### File List

- `_bmad-output/implementation-artifacts/1-3-normalize-inbound-message-metadata.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `prisma/migrations/0003_add_inbound_message_metadata/migration.sql`
- `prisma/schema.prisma`
- `src/app/api/inquiries/route.ts`
- `src/app/inquiries/page.tsx`
- `src/app/intake/page.tsx`
- `src/server/inquiries/inbound-message.test.ts`
- `src/server/inquiries/inbound-message.ts`
- `src/server/inquiries/index.ts`
- `src/server/inquiries/repository.ts`
- `src/server/inquiries/schema.test.ts`
- `src/server/inquiries/schema.ts`
- `src/server/inquiries/service.test.ts`
- `src/server/inquiries/service.ts`
- `src/server/inquiries/types.ts`
- `tests/api/inquiries-route.test.ts`
- `tests/e2e/inquiry-capture.spec.ts`
- `tests/integration/inquiry-persistence.test.ts`

## Change Log

- 2026-06-17: Created ready-for-dev story context for Story 1.3.
- 2026-06-17: Applied Party Mode tightening for timestamp ownership, connector-neutral AC2 tests, attachment ownership, reference-only UI copy, no early duplicate behavior, and migration/backfill guardrails.
- 2026-06-18: Implemented Story 1.3 inbound-message normalization, attachment-reference persistence/UI/API coverage, verification hardening, and moved story to review.
- 2026-06-18: Applied code review patches, verified the full Story 1.3 path, and moved story to done.

## Open Questions

- None blocking. Treat attachment handling as reference-only/document-presence notes until a later story explicitly adds file storage, parsing, retention, and access-control requirements.
