---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.1: Establish Manual Qualification and Routing Baseline

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a staff user,
I want to classify, complete, route, hold, or assign an inquiry without AI,
so that the product has a trustworthy operational baseline before AI assistance is introduced.

## Acceptance Criteria

1. Given an inquiry exists with an active business configuration version, when staff manually qualifies the inquiry, then staff can set the primary category, secondary tags if needed, structured fields, missing fields, route target, hold reason, owner or workflow, and suggested next action, and the current canonical inquiry values are stored separately from any future AI-suggested values.
2. Given route rules are configured for the inquiry's snapshotted business configuration version, when deterministic routing runs without AI output, then the system can route or hold the inquiry using configured category, required-field, risk, hold-reason, and route-target rules, and the route result records assignment mode as `manual`, `rule_based`, or `staff_confirmed`.
3. Given staff changes category, fields, missing-field status, route target, owner/workflow, hold reason, suggested next action, or status, when the change is saved, then the previous value, new value, actor, timestamp, configuration version, and optional internal note are recorded as auditable history.
4. Given qualification and routing are saved together, when qualification persistence, route-result persistence, status update, or audit-event persistence fails, then the whole save fails and no partial current-state update is returned as successful.
5. Given the inquiry has a snapshotted `BusinessConfigVersion`, when the active/default configuration later changes, then the story does not recompute or reinterpret the inquiry's current qualification, missing fields, or route result against the newer configuration.
6. Given staff or policy changes route/hold information, when the inquiry is rendered or listed, then `Inquiry.status` remains the lifecycle/queue state, while the route result explains whether the inquiry is `routed` or `held`, and route target/owner/workflow remain assignment metadata rather than status values.
7. Given staff provides a suggested next action, when it is persisted, then it is stored as a bounded internal operational next step only and is not sent to the customer or treated as generated customer-facing copy.

## Tasks / Subtasks

- [x] Define canonical qualification and routing contracts. (AC: 1, 2, 3, 5, 6, 7)
  - [x] Add a focused server module such as `src/server/qualification` for canonical qualification, field completion, manual routing, and deterministic no-AI routing helpers.
  - [x] Define runtime schemas with Zod for primary category, secondary category tags, structured field values, missing field keys, route target, owner or workflow, hold reason, suggested next action, actor metadata, and optional note.
  - [x] Validate category keys, field keys, route target keys, hold reason keys, and routing rules against the inquiry's snapshotted active `BusinessConfigVersion` payload. Do not accept values from another config version.
  - [x] Store canonical staff/policy-confirmed values in qualification records. Do not add AI-suggestion columns, AI confidence fields, AI rationale, prompt text, or model metadata in this story.
  - [x] Define assignment modes exactly or equivalently as `manual`, `rule_based`, and `staff_confirmed`, with precedence rules:
    - `manual`: staff directly chooses route target, owner/workflow, or hold reason; staff-supplied values win after config validation.
    - `rule_based`: the deterministic helper chooses the route or hold result from canonical category and field completion; staff-supplied route target/hold reason must be absent or match the computed result.
    - `staff_confirmed`: staff confirms or overrides a deterministic suggestion; the staff-confirmed route target or hold reason wins after config validation and must be distinguishable from pure `rule_based`.
  - [x] Define route decisions exactly or equivalently as `routed` and `held`.
  - [x] Keep status, route, and assignment semantics separate: `Inquiry.status` is the lifecycle/queue state; route decision is `routed` or `held`; route target and owner/workflow are assignment metadata.
  - [x] Keep owner/workflow handling generic. Route targets come from configuration; optional owner ids and workflow keys may be bounded strings until a staff/user directory exists.
  - [x] Align actor metadata with `inquiryEventActorTypeSchema` (`staff`, `system`, `channel`). For this story's staff proof path, use `staff` with a real actor id when available or a stable bounded placeholder such as `demo-staff` until authentication exists.
  - [x] Treat `suggestedNextAction` as a bounded internal operational note. It must not be rendered or sent as customer-facing reply text.
- [x] Persist current canonical qualification and route result data. (AC: 1, 2, 4, 5, 6)
  - [x] Update `prisma/schema.prisma` and add `prisma/migrations/0006_manual_qualification_routing_baseline/migration.sql` or the next migration folder.
  - [x] Use explicit model names such as `InquiryQualification`, `InquiryQualificationField`, and `InquiryRouteResult` or very close equivalents. Avoid generic tables that blur the aggregate boundary.
  - [x] Add a current canonical qualification model or equivalent relation. Recommended stored facts:
    - inquiry id, unique for the current canonical qualification
    - business config version id, key, and version snapshot
    - primary category key
    - secondary category tag keys
    - current missing field keys computed for this inquiry/config-version snapshot
    - suggested next action
    - current hold reason key, if held
    - current route result id or an equivalent unambiguous pointer to the latest canonical route result
    - actor type and actor id for the last manual/staff-confirmed save
    - created and updated timestamps
  - [x] Add structured field persistence. Preferred: one row per canonical field value with `fieldKey`, nullable `value`, `isRequired`, `isMissing`, value mode, optional bounded note, and timestamps. A tightly validated JSON shape is acceptable only if it preserves equivalent queryable facts for missing-field reporting later.
  - [x] Treat `missingFieldKeys` as the current snapshot for the inquiry's snapshotted config version. Compute it on save from configured required fields plus canonical field values, allow additional valid staff-marked missing fields, and never recompute historical qualification or route history when active/default config changes.
  - [x] Add route result persistence. Recommended stored facts:
    - inquiry id and qualification id if available
    - business config version id, key, and version snapshot
    - nullable route target key
    - nullable owner id or workflow key
    - assignment mode: `manual`, `rule_based`, or `staff_confirmed`
    - decision: `routed` or `held`
    - nullable hold reason key
    - reason text or rule key
    - actor type, actor id, and timestamp
  - [x] Keep current state and history distinct: the qualification record is the current canonical snapshot; audit events are history; route results may keep history only if the current route result is explicitly addressable and deterministic to read.
  - [x] Add indexes for inquiry lookup, category reporting, missing-field reporting, route target reporting, hold reason reporting, assignment mode, and config version snapshot.
  - [x] Preserve existing `Inquiry`, `AttachmentReference`, and `InquiryEvent` behavior. Do not rewrite inquiry capture, duplicate prevention, or foundational event persistence.
- [x] Implement the manual qualification service path. (AC: 1, 3, 4, 5, 6, 7)
  - [x] Add a service function such as `saveManualQualification` that loads the inquiry, loads the inquiry's exact business config version, validates the staff-supplied canonical values against that config, saves the current qualification, saves the current route result, applies any status change, writes audit events, and returns the updated qualification plus route result.
  - [x] Run qualification, fields, route result, status update, and audit events as one unit of work. Use a Prisma transaction for durable paths and equivalent rollback/no-partial-success behavior for in-memory paths.
  - [x] Add `findById` or equivalent to `InquiryRepository` so qualification code can verify the target inquiry, read its snapshotted business config version id/key/version, and preserve in-memory/Prisma parity.
  - [x] Reuse the existing configuration service/repository. Do not parse seed data directly from `seed-data.ts` inside qualification logic.
  - [x] Compute missing required fields from the active config's `requiredFieldRules` for the selected primary category. Staff may explicitly mark additional valid fields as missing, but required fields without values must remain missing unless explicitly marked not applicable with a bounded note.
  - [x] Keep field values bounded and typed according to the config field definition. `text` values should be trimmed; `attachment_reference` values should refer to reference-only attachment information and must not imply file contents were processed.
  - [x] Reject unknown payload keys, unknown category keys, unknown field keys, unknown route targets, unknown hold reasons, invalid assignment modes, and invalid status values.
  - [x] Reject staff-supplied route targets or hold reasons that contradict the deterministic result unless `assignmentMode` is `manual` or `staff_confirmed`.
  - [x] Support an optional `expectedQualificationUpdatedAt` or equivalent current-state guard. If supplied and stale, reject with a conflict response instead of silently overwriting another staff save.
  - [x] Support staff-supplied notes as bounded internal audit notes. Do not generate or send customer replies.
- [x] Implement deterministic no-AI routing over canonical data. (AC: 2, 4, 6)
  - [x] Add a deterministic routing helper that reads the active config's `routingRules`, `requiredFieldRules`, `routeTargets`, `holdReasons`, and `confidencePolicy`.
  - [x] If a configured routing rule matches the canonical primary category and all required fields are present, create a `routed` route result with assignment mode `rule_based` unless staff explicitly confirms or overrides it as `staff_confirmed`.
  - [x] If required fields are missing, create a `held` route result with hold reason `missing_required_fields`.
  - [x] If no configured route target matches the category, create a `held` route result with hold reason `no_route_match`.
  - [x] If staff selects `human_escalation` or a risk/commitment hold reason, keep the inquiry held or escalated for staff review rather than treating it as safely routed.
  - [x] Record assignment mode accurately:
    - `manual`: staff directly chooses route/owner without policy auto-selection.
    - `rule_based`: deterministic policy chooses the configured route target from canonical data.
    - `staff_confirmed`: staff confirms or overrides a system/policy route.
  - [x] Implement the following routing/status truth table or an equivalent explicit mapping:

| Input condition | Decision | Assignment mode | Hold reason | Route target | Default status | Write behavior |
| --- | --- | --- | --- | --- | --- | --- |
| Inquiry id not found | none | none | none | none | unchanged | Reject `404`; no qualification, route, status, or audit write |
| Payload key/category/field/route/hold does not exist in the inquiry's config version | none | none | none | none | unchanged | Reject validation error; no qualification, route, status, or audit write |
| `expectedQualificationUpdatedAt` is supplied and stale | none | none | none | none | unchanged | Reject conflict; no qualification, route, status, or audit write |
| Required configured fields are missing | `held` | `rule_based` unless staff supplied `manual`/`staff_confirmed` | `missing_required_fields` | null unless staff selects a valid manual target for follow-up ownership | `Needs Info` | Save qualification, fields, route result, status event, and hold event atomically |
| Primary category has no matching route rule or route target | `held` | `rule_based` unless staff supplied `manual`/`staff_confirmed` | `no_route_match` | null | `Ready for Review` | Save atomically |
| Primary category is `human_escalation` or staff selects risk/commitment/manual-review hold | `held` | `manual` or `staff_confirmed` when staff selected, otherwise `rule_based` | configured hold reason such as `urgent_or_sensitive`, `technical_or_commercial_review`, or `commitment_requested` | `staff_review` when configured and valid, otherwise null | `Escalated` | Save atomically |
| Required fields are complete and a matching routing rule exists | `routed` | `rule_based` unless staff confirmation/override is explicit | null | configured route target | `Assigned` | Save atomically |
| Staff directly chooses a valid route/owner/workflow with `assignmentMode: manual` | `routed` or `held` based on staff input | `manual` | required if held, null if routed | staff-selected valid route target when routed | `Assigned` if routed, `Ready for Review` or `Escalated` if held based on hold reason | Save atomically |
| Staff confirms or overrides a deterministic suggestion with `assignmentMode: staff_confirmed` | `routed` or `held` based on confirmed input | `staff_confirmed` | required if held, null if routed | staff-confirmed valid route target when routed | derived from decision/hold reason unless staff supplies a valid allowed status | Save atomically |

  - [x] Do not implement AI classification, AI extraction, AI confidence scoring, prompt construction, OpenAI calls, background jobs, or retry queues.
- [x] Record auditable history through the status-audit boundary. (AC: 3, 4, 6)
  - [x] Extend `src/server/status-audit/schema.ts` with qualification/routing event types. Recommended event types:
    - `manual_qualification_saved`
    - `route_decided`
    - `hold_created`
    - `status_changed`
  - [x] Extend the existing event type enum and metadata map; do not create a parallel audit system for qualification.
  - [x] Each event must include inquiry id, source, actor type, actor id when available, business config version id/key/version, occurred timestamp, created timestamp, and strict structured metadata.
  - [x] Use a stable metadata change shape for auditable values:
    - `changes: Array<{ field: string; fieldKey?: string; previousValue: unknown; newValue: unknown }>`
    - include `actorType`, `actorId`, `actorLabel` when supplied, `occurredAt`, `businessConfigVersionId`, `businessConfigKey`, `businessConfigVersion`, and bounded `note` when supplied.
  - [x] `manual_qualification_saved` metadata must include changed fields with previous and new values, including category, secondary tags, structured fields, missing fields, route target, owner/workflow, hold reason, suggested next action, and note when provided.
  - [x] `route_decided` metadata must include previous and new decision context when available, decision, route target key when routed, owner/workflow when supplied, assignment mode, reason or rule key, missing field keys if relevant, and config version.
  - [x] `hold_created` metadata must include previous hold reason if any, hold reason key, reason, missing field keys or risk signals when relevant, assignment mode if applicable, and config version.
  - [x] `status_changed` metadata must include from status, to status, actor type, actor id when available, reason or note when supplied, and whether the transition was accepted or blocked if blocked-transition recording is implemented.
  - [x] The route handler may accept temporary staff actor metadata for the proof UI, but the service must normalize it to the allowed audit actor types and should use a bounded placeholder such as `demo-staff` when no authenticated user exists.
  - [x] Event metadata may include bounded structured field values because AC3 requires previous/new values, but it must not duplicate raw original messages, raw connector payloads, uploaded file contents, OCR output, or unbounded notes.
  - [x] If qualification persistence succeeds but required audit event persistence fails, the service must not return success. Use a Prisma transaction for durable paths or rollback support for in-memory paths.
- [x] Update API and minimal staff proof surfaces. (AC: 1, 2, 3, 4, 6, 7)
  - [x] Add a thin route handler such as `PUT /api/inquiries/[inquiryId]/qualification` for creating or replacing the current canonical manual qualification. The route handler must call the qualification service and map validation/not-found/conflict errors to safe client responses.
  - [x] Consider `GET /api/inquiries/[inquiryId]/qualification` or a service-backed page load if the UI needs to show the saved current qualification.
  - [x] Keep root `GET`/`POST /api/inquiries` behavior from Epic 1 intact. Do not add unsupported mutation handlers to the root `/api/inquiries` route.
  - [x] Add a minimal staff-facing proof page or form, such as `/inquiries/[inquiryId]/qualification`, where staff can set category, field values, missing fields, route target, hold reason, owner/workflow, suggested next action, and note for one inquiry.
  - [x] Include the current qualification updated-at value in the proof UI when available and submit it as `expectedQualificationUpdatedAt` or an equivalent stale-save guard.
  - [x] Use temporary `staff` actor metadata for the proof UI with a bounded placeholder actor id when authentication is absent; do not expose an arbitrary actor-type selector.
  - [x] Keep the UI compact and operational. Do not build the full Epic 3 queue/detail workbench, side-by-side AI/current comparison view, correction workflow, saved views, reporting, bulk actions, or role-based permissions in this story.
  - [x] Update `/inquiries` only enough to reveal current category, route/hold, and assignment mode if the implementation exposes those values. Preserve bounded message previews and text labels for status/hold state.
  - [x] Ensure every status, hold reason, route state, and missing-field indicator is conveyed by text, not color alone.
- [x] Preserve status semantics without overbuilding Epic 3. (AC: 2, 3, 6)
  - [x] Support status updates that naturally result from qualification and routing, especially `Needs Info`, `Ready for Review`, `Assigned`, and `Escalated`.
  - [x] Validate status values against the existing `inquiryStatusSchema`.
  - [x] Use derived default status values unless staff supplies a valid allowed status:
    - `held` with `missing_required_fields` defaults to `Needs Info`.
    - `held` with `urgent_or_sensitive`, `technical_or_commercial_review`, `commitment_requested`, or `human_escalation` semantics defaults to `Escalated`.
    - `held` with `no_route_match`, `unsupported_category`, or `configuration_error` defaults to `Ready for Review`.
    - `routed` defaults to `Assigned`.
  - [x] Use the canonical state model from `epics.md` as the guardrail. At minimum, prevent obviously invalid outcomes such as marking `Escalated` as an auto-confirmed route, treating route target as a status, or moving `Closed` inquiries without explicit future scope.
  - [x] Record status changes as audit events when this story changes inquiry status.
  - [x] Do not implement the full Epic 3 stale-update conflict workflow, full status management UI, or reporting calculations. Add a simple updated-at or current-status guard only if needed to prevent silent overwrites in the proof UI.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6, 7)
  - [x] Add schema tests for manual qualification payload validation, config-key validation, assignment mode values, route decisions, missing-field computation, and unknown-key rejection.
  - [x] Add service tests proving a staff user can save canonical qualification values for an existing inquiry using `generic-operations-demo@1.0.0`.
  - [x] Add service tests proving unknown category, unknown secondary tag, unknown field, unknown route target, and unknown hold reason are rejected.
  - [x] Add service tests proving values from `home-services-demo@1.0.0` or any other non-matching config version are rejected for an inquiry snapshotted to `generic-operations-demo@1.0.0`.
  - [x] Add service tests proving missing required fields create a held route result with `missing_required_fields`.
  - [x] Add service tests proving complete required fields plus a matching routing rule creates a routed result with assignment mode `rule_based`.
  - [x] Add service tests proving manual route/owner choice records assignment mode `manual`, and staff confirmation or override records `staff_confirmed`.
  - [x] Add table-driven service tests covering the routing/status truth table, including not-found, validation failure, stale conflict, missing required fields, no route match, human escalation/risk hold, rule-based route, manual route, and staff-confirmed override.
  - [x] Add event tests proving qualification saves, route decisions, holds, and status changes record previous value, new value, actor, timestamp, config version, optional note, and the exact `changes` metadata shape.
  - [x] Add atomicity tests proving qualification, fields, route result, status update, and audit events either all persist or all roll back/no-op when any required write fails.
  - [x] Add tests proving `expectedQualificationUpdatedAt` stale saves are rejected with conflict and do not write audit events.
  - [x] Add tests proving the proof path normalizes missing auth to the bounded `staff`/`demo-staff` actor metadata and does not allow arbitrary actor-type spoofing.
  - [x] Add tests proving no AI-suggestion fields, AI confidence fields, prompt/model metadata, or customer-facing generated replies are accepted or persisted in this story.
  - [x] Add repository tests proving in-memory qualification/route data is defensively cloned and sorted deterministically.
  - [x] Add API tests for the new qualification route, safe validation errors, not-found inquiry handling, and root `/api/inquiries` regression behavior.
  - [x] Add conditional Prisma integration tests proving qualification, field values, route results, and audit events persist together when `TEST_DATABASE_URL` exists. Skip cleanly when absent.
  - [x] Add Playwright smoke coverage only if a visible proof UI is added; keep it to one happy-path manual qualification and one held/missing-fields path.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` before moving to review if Playwright-visible UI changes are included.

### Review Findings

- [x] [Review][Patch] Rule-based routing accepts staff-supplied route or hold values when the deterministic value is absent [src/server/qualification/schema.ts:479]
- [x] [Review][Patch] Staff-confirmed saves can turn deterministic held routes into routed assignments [src/server/qualification/schema.ts:508]
- [x] [Review][Patch] Status overrides can contradict the route decision and hold state [src/server/qualification/schema.ts:270]
- [x] [Review][Patch] Expected qualification timestamp checks are preflight-only and not enforced atomically with persistence [src/server/qualification/service.ts:84]
- [x] [Review][Patch] Qualification API trusts client-supplied audit actor identifiers before authentication exists [src/app/api/inquiries/[inquiryId]/qualification/route.ts:32]
- [x] [Review][Patch] Editing an existing qualification in the proof UI saves blank/default controls over current values [src/app/inquiries/[inquiryId]/qualification/page.tsx:70]
- [x] [Review][Patch] Structured field values are accepted without a field-value length bound [src/server/qualification/schema.ts:44]
- [x] [Review][Patch] Blank optional structured fields are persisted as provided null values [src/server/qualification/schema.ts:347]
- [x] [Review][Patch] Audit change metadata omits field missing state, value mode, notes, and removals [src/server/qualification/service.ts:337]
- [x] [Review][Patch] Secondary category tags are read from payloads but unreachable in the proof UI [src/app/inquiries/[inquiryId]/qualification/qualification-form.tsx:47]
- [x] [Review][Patch] Deterministic hold reasons are not validated against the inquiry's snapshotted config [src/server/qualification/schema.ts:421]

## Dev Notes

### Current Repository State

- Epic 1 is complete and `epic-1-retrospective` is done in sprint status.
- Story 1.1 seeded `generic-operations-demo@1.0.0` as the active default configuration and `home-services-demo@1.0.0` as a second active non-default configuration.
- Story 1.2 added durable inquiry capture through `src/server/inquiries`, `GET`/`POST /api/inquiries`, `/intake`, `/inquiries`, Prisma `Inquiry`, config snapshotting, and initial statuses `New` and `Pending`.
- Story 1.3 added deterministic `InboundMessage` normalization and reference-only `AttachmentReference` persistence.
- Story 1.4 added exact `channel + channelMessageId` idempotency, duplicate-candidate metadata, duplicate race fallback handling, and duplicate-aware proof UI/API behavior.
- Story 1.5 added `src/server/status-audit` with `InquiryEvent` schemas/repositories and foundational events for message receipt, inquiry creation, exact duplicates, and suspected duplicates.
- Current latest git baseline for this story is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`).
- Installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.
- Latest npm checks during story creation: Next `16.2.9`, Prisma CLI/client `7.8.0`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`. TypeScript npm lookup hung; use installed `5.9.3`. Do not upgrade Prisma or other framework majors in this story.
- No `project-context.md` exists in this checkout; use planning artifacts, implementation artifacts, and live source files as project context.

### Concrete Seed Configuration Values To Use In Tests

Use `generic-operations-demo@1.0.0` as the default test configuration unless a test explicitly proves non-default config binding.

Configured categories include:

- `sales_product_inquiry`
- `appointment_booking_inquiry`
- `service_job_request`
- `project_inquiry`
- `support_existing_customer`
- `general_inquiry`
- `human_escalation`

Configured route targets include:

- `sales_intake`
- `scheduling_front_desk`
- `service_operations`
- `project_account_intake`
- `support_operations`
- `general_intake`
- `staff_review`

Configured hold reasons include:

- `missing_required_fields`
- `low_confidence`
- `urgent_or_sensitive`
- `technical_or_commercial_review`
- `commitment_requested`
- `unsupported_category`
- `no_route_match`
- `duplicate_suspected`
- `configuration_error`

Useful required-field fixture:

- `project_inquiry` requires `customer_or_organization`, `contact_details`, `site_or_location`, `current_stage`, `needs_or_issue_description`, `timeline_or_urgency`, `available_documents_or_media`, `stakeholders_involved`, and `preferred_follow_up_channel`.
- A complete `service_job_request` can route to `service_operations` when required fields are present.
- An incomplete `project_inquiry` should hold with `missing_required_fields`.
- `human_escalation` should route/hold toward `staff_review` and must not be treated as a safe auto-route.

### Current Files To Read Before Editing

- `prisma/schema.prisma`
  - Current state: `BusinessConfig`, `BusinessConfigVersion`, `Inquiry`, `AttachmentReference`, and `InquiryEvent`.
  - This story changes: add canonical qualification, field value, and route result persistence.
  - Preserve: config FK and snapshots on `Inquiry`, duplicate metadata/unique guard, attachment reference ownership, and existing `InquiryEvent` indexes.
- `src/server/configuration/schema.ts`
  - Current state: validates business config payloads, categories, field definitions, required-field rules, route targets, routing rules, hold reasons, escalation rules, confidence policy, and approved guidance.
  - This story changes: consume these types/schemas for validation; do not loosen them.
  - Preserve: active/default semantics and cross-reference validation.
- `src/server/configuration/seed-data.ts`
  - Current state: owns concrete seeded config keys for categories, fields, route targets, hold reasons, routing rules, confidence thresholds, and approved guidance.
  - This story changes: tests should exercise these values through the configuration service, not by hardcoding alternative fake configs that bypass real seed shape.
- `src/server/inquiries/schema.ts`
  - Current state: owns inquiry status enum, processing status, capture input, create input, duplicate result, and inquiry record shape.
  - This story changes: qualification service may reuse `inquiryStatusSchema`; avoid cramming qualification schemas into this file unless the existing inquiry record shape genuinely changes.
  - Preserve: strict capture payload validation, source/channel consistency, duplicate schemas, and date parsing.
- `src/server/inquiries/repository.ts`
  - Current state: in-memory and Prisma inquiry repositories support create, create-with-events, exact duplicate lookup, duplicate candidate lookup, newest-first list, delete/clear, and defensive cloning.
  - This story changes: add `findById` or equivalent if qualification needs direct inquiry lookup.
  - Preserve: `INQUIRY_LIST_LIMIT = 100`, newest-first ordering, globalThis fallback, and Prisma materialization through schemas.
- `src/server/inquiries/service.ts`
  - Current state: creates inquiries, resolves config, checks duplicates, persists required events, lists inquiries, and supports dependency injection for tests.
  - This story changes: likely no direct qualification logic here. Add only helper exports or repository support if needed.
  - Preserve: existing capture/duplicate/event behavior and safe error semantics.
- `src/server/status-audit/schema.ts`
  - Current state: event types are `message_received`, `inquiry_created`, `duplicate_detected`, and `duplicate_suspected`, with event-specific metadata validation.
  - This story changes: extend event types and metadata validation for manual qualification, route, hold, and status-change events.
  - Preserve: strict metadata validation, config snapshot requirements, event ordering, and no raw message text in foundational metadata.
- `src/server/status-audit/repository.ts`
  - Current state: in-memory and Prisma event repositories implement `createMany`, `list`, `clear`, cloning, stable ordering, and filters.
  - This story changes: reuse for qualification/routing events; no need for a second audit repository unless the current interface cannot support transactional writes.
  - Preserve: in-memory/Prisma parity and stable event ordering.
- `src/app/api/inquiries/route.ts`
  - Current state: root `GET` and `POST` only, with safe `400`/`404`/`409` mappings.
  - This story changes: do not add root mutation handlers. Add nested qualification route handlers instead.
- `src/app/inquiries/page.tsx`
  - Current state: read-only table with sender/channel/source/status/processing/duplicate/received/config/attachments/message preview.
  - This story changes: optionally show compact current qualification/route/hold indicators or link to a qualification page.
  - Preserve: compact log scope, bounded message preview, and text labels.
- `tests/api/inquiries-route.test.ts`, `src/server/inquiries/service.test.ts`, `src/server/status-audit/schema.test.ts`, `src/server/status-audit/repository.test.ts`, and `tests/integration/inquiry-persistence.test.ts`
  - Current state: cover strict API behavior, service/repository parity, foundational events, duplicate outcomes, and conditional PostgreSQL persistence.
  - This story changes: extend similar patterns for qualification, route results, and audit events.
  - Preserve: route-test dependency cleanup and conditional integration skip when `TEST_DATABASE_URL` is absent.

### Recommended New Files

- `src/server/qualification/schema.ts`
- `src/server/qualification/types.ts`
- `src/server/qualification/repository.ts`
- `src/server/qualification/service.ts`
- `src/server/qualification/index.ts`
- `src/server/qualification/schema.test.ts`
- `src/server/qualification/repository.test.ts`
- `src/server/qualification/service.test.ts`
- `src/app/api/inquiries/[inquiryId]/qualification/route.ts`
- `tests/api/inquiry-qualification-route.test.ts`
- `src/app/inquiries/[inquiryId]/qualification/page.tsx` or an equivalent minimal proof page if UI proof is implemented
- `tests/e2e/manual-qualification.spec.ts` if a Playwright-visible proof UI is implemented
- `prisma/migrations/0006_manual_qualification_routing_baseline/migration.sql`

### Recommended Contract Shape

Use these names or very close equivalents unless local implementation details require better names:

```ts
type QualificationActorType = "staff" | "system" | "channel";

type QualificationAssignmentMode =
  | "manual"
  | "rule_based"
  | "staff_confirmed";

type RouteDecision = "routed" | "held";

type QualificationFieldValueMode =
  | "provided"
  | "missing"
  | "not_applicable";

type QualificationFieldInput = {
  fieldKey: string;
  value?: string;
  isMissing?: boolean;
  note?: string;
};

type QualificationAuditChange = {
  field: string;
  fieldKey?: string;
  previousValue: unknown;
  newValue: unknown;
};

type QualificationFieldRecord = {
  id: string;
  qualificationId: string;
  inquiryId: string;
  fieldKey: string;
  value: string | null;
  valueMode: QualificationFieldValueMode;
  isRequired: boolean;
  isMissing: boolean;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type SaveManualQualificationInput = {
  inquiryId: string;
  primaryCategoryKey: string;
  secondaryTagKeys?: string[];
  fields: QualificationFieldInput[];
  missingFieldKeys?: string[];
  routeTargetKey?: string;
  ownerId?: string;
  workflowKey?: string;
  assignmentMode?: QualificationAssignmentMode;
  holdReasonKey?: string;
  suggestedNextAction?: string;
  status?: InquiryStatus;
  actorType: QualificationActorType;
  actorId?: string;
  actorLabel?: string;
  note?: string;
  expectedQualificationUpdatedAt?: string;
};

type QualificationRecord = {
  id: string;
  inquiryId: string;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  primaryCategoryKey: string;
  secondaryTagKeys: string[];
  fields: QualificationFieldRecord[];
  missingFieldKeys: string[];
  holdReasonKey: string | null;
  currentRouteResultId: string | null;
  suggestedNextAction: string | null;
  actorType: QualificationActorType;
  actorId: string | null;
  actorLabel: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type RouteResultRecord = {
  id: string;
  inquiryId: string;
  qualificationId: string | null;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  decision: RouteDecision;
  routeTargetKey: string | null;
  ownerId: string | null;
  workflowKey: string | null;
  assignmentMode: QualificationAssignmentMode;
  holdReasonKey: string | null;
  reason: string;
  actorType: QualificationActorType;
  actorId: string | null;
  actorLabel: string | null;
  createdAt: Date;
};

type QualificationEventMetadata = {
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  actorType: QualificationActorType;
  actorId: string | null;
  actorLabel?: string;
  occurredAt: string;
  changes?: QualificationAuditChange[];
  note?: string;
};
```

Implementation notes:

- `secondaryTagKeys` must be valid category keys. It should not include duplicate values; avoid repeating the primary category unless a strong product reason exists.
- `fields` must use configured field keys. Empty text values should become missing, not silently become completed fields.
- `missingFieldKeys` must be valid configured field keys and must include required fields that have no usable value.
- `routeTargetKey` must be a configured route target key.
- `holdReasonKey` must be a configured hold reason key.
- `suggestedNextAction` is an internal next step, not a customer-facing reply or promise.
- `assignmentMode` controls precedence: `manual` accepts staff route/hold/owner choices after validation, `rule_based` uses the deterministic helper result, and `staff_confirmed` records that staff accepted or overrode a deterministic suggestion.
- `Inquiry.status` is updated from the route/hold outcome but must not be confused with route target, owner, workflow, or hold reason.
- `currentRouteResultId` or an equivalent pointer must make the current route result deterministic even if route results also keep history.
- `expectedQualificationUpdatedAt` is optional for service callers, but when supplied it must protect against stale proof-UI overwrites.
- `actorType` must remain compatible with `inquiryEventActorTypeSchema`; the manual proof route should use `staff`, not expose arbitrary actor types.
- Staff-selected sensitive field values may be stored because the product needs canonical qualification and audit, but treat them as sensitive everywhere they are shown or logged.

### Scope Boundaries

- Do not build Story 2.2 AI qualification schema or OpenAI calls.
- Do not build Story 2.3 AI classification.
- Do not build Story 2.4 AI/configured extraction beyond manual structured field entry and missing-field computation.
- Do not build Story 2.5 customer-facing follow-up generation. Suggested next action can be an internal note only.
- Do not build full Story 2.6 policy routing beyond the no-AI deterministic baseline needed here.
- Do not build Story 2.7's full qualification/routing event suite beyond the Story 2.1 events required to audit manual qualification and route/hold outcomes.
- Do not build Epic 3's full exception workbench, correction UX, stale-update conflict resolution, detailed activity timeline, filters, or reporting.
- Do not add production auth/RBAC in this story, but keep the deferred access-control risk visible because new staff-facing data may be exposed.
- Do not add request-size/rate-abuse handling unless required to avoid making the new route meaningfully worse than the existing API surface.
- Do not add file upload/OCR or imply attachment contents were processed.

### Latest Technical Notes

- Keep one TypeScript Next.js App Router application with modular service boundaries under `src/server/*`.
- Use Route Handlers for the nested qualification API, but keep handlers thin and push domain behavior into services.
- Use Prisma `6.19.3` because this repo is installed and locked there. Prisma latest reported `7.8.0`, but a major upgrade is out of scope for Story 2.1.
- Use Zod `4.4.3` and the repo's existing `.superRefine` style for cross-field validation. Do not mass-refactor validation.
- Use Vitest `4.1.9` and Playwright `1.61.0` in the existing test layout.
- Use `next build --webpack` through `npm run build`, as already configured.
- Conditional PostgreSQL tests should continue to skip when `TEST_DATABASE_URL` is absent.

### Testing Requirements

- Use in-memory repositories for fast unit/service/API tests.
- Add conditional Prisma integration tests only under `TEST_DATABASE_URL`, and delete new qualification/route rows before deleting inquiries in teardown.
- Keep test data anchored on `generic-operations-demo@1.0.0` unless a test explicitly covers `home-services-demo@1.0.0`.
- Prove in-memory and Prisma paths persist equivalent qualification, field, route, and event data.
- Prove audit events are required for successful saves, using transaction or rollback behavior.
- Prove existing inquiry capture, duplicate prevention, foundational events, and `/api/inquiries` behavior do not regress.

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Service/API/UI tests prove staff can save canonical primary category, secondary tags, fields, missing fields, route target, hold reason, owner/workflow, and suggested next action for an existing inquiry, and those values are stored separately from any future AI-suggestion shape. |
| AC2 | Service tests prove config-based deterministic routing can route complete inquiries and hold incomplete/no-route/risk cases without AI output, with assignment mode `manual`, `rule_based`, or `staff_confirmed` recorded correctly. |
| AC3 | Event/schema/repository/integration tests prove previous value, new value, actor, timestamp, config version, and optional note are persisted for qualification, route/hold, owner/workflow, and status changes. |
| AC4 | Service/repository/integration tests prove qualification, field, route, status, and audit writes succeed or fail atomically with no partial success. |
| AC5 | Service tests prove qualification and routing validate against the inquiry's snapshotted config version and do not drift when a different active/default config exists. |
| AC6 | Service/API/UI tests prove inquiry status remains separate from route decision, hold reason, route target, owner, and workflow metadata. |
| AC7 | Schema/API/UI tests prove suggested next action is bounded internal text only and customer-facing generated-reply fields are rejected. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.1-Establish-Manual-Qualification-and-Routing-Baseline]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Canonical-Inquiry-State-Model]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Information-Extraction-and-Missing-Detail-Detection]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-and-Human-Confirmation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.4-Routing-and-Exception-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.5-Status-and-Audit-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#State-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/epic-1-retro-2026-06-18.md#Next-Epic-Preview]
- [Source: _bmad-output/implementation-artifacts/deferred-work.md]
- [Source: src/server/configuration/seed-data.ts]
- [Source: src/server/status-audit/schema.ts]
- [Source: package.json#scripts]
- [Source: package.json#dependencies]

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

- 2026-06-18: Confirmed red phase for qualification contract tests (`npm test -- src/server/qualification/schema.test.ts`) failed on missing module, then passed after adding schemas and deterministic draft helper.
- 2026-06-18: Confirmed red phase for qualification repository tests (`npm test -- src/server/qualification/repository.test.ts`) failed on missing repository, then passed after adding in-memory/Prisma persistence and migration.
- 2026-06-18: Confirmed red phase for service/audit tests, then passed `npm test -- src/server/status-audit/schema.test.ts src/server/qualification/service.test.ts` after service orchestration and audit schema updates.
- 2026-06-18: Confirmed red phase for nested qualification API tests, then passed after adding `GET`/`PUT /api/inquiries/[inquiryId]/qualification`.
- 2026-06-18: Final verification passed: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.
- 2026-06-19: Code-review patches applied for routing truth-table contradictions, atomic expected-version enforcement, audit actor hardening, richer field audit diffs, bounded field values, proof UI prefill/secondary tags, and deterministic hold-reason validation. Verification passed: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.

### Implementation Plan

- Add `src/server/qualification` as the canonical manual qualification boundary: schemas and pure config-bound routing first, then repository persistence, service orchestration, API/UI proof paths, and verification.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Added strict qualification input schemas, assignment/decision/value-mode contracts, seeded-config key validation, missing-field computation, and deterministic manual/no-AI routing draft behavior.
- Added durable current qualification, structured field, and route-result persistence models plus repository coverage for current-state replacement and route history.
- Added manual qualification service orchestration with deterministic routing, stale-save protection, atomic status/audit persistence, and status-audit metadata for qualification, route, hold, and status changes.
- Added nested qualification API, compact staff proof form, inquiry-list qualification summaries, API/integration/e2e coverage, and final verification.
- Resolved BMAD code-review findings with stricter route/status validation, storage-time stale-save checks, server-owned proof actor metadata, current-value proof UI editing, secondary tag controls, and structured field audit regression coverage.

### File List

- _bmad-output/implementation-artifacts/2-1-establish-manual-qualification-and-routing-baseline.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- prisma/migrations/0006_manual_qualification_routing_baseline/migration.sql
- prisma/schema.prisma
- src/app/api/inquiries/[inquiryId]/qualification/route.ts
- src/app/inquiries/[inquiryId]/qualification/page.tsx
- src/app/inquiries/[inquiryId]/qualification/qualification-form.tsx
- src/app/inquiries/page.tsx
- src/server/inquiries/repository.ts
- src/server/inquiries/service.test.ts
- src/server/inquiries/types.ts
- src/server/qualification/repository.ts
- src/server/qualification/repository.test.ts
- src/server/qualification/index.ts
- src/server/qualification/schema.ts
- src/server/qualification/schema.test.ts
- src/server/qualification/service.ts
- src/server/qualification/service.test.ts
- src/server/qualification/types.ts
- src/server/status-audit/schema.ts
- src/server/status-audit/schema.test.ts
- src/server/status-audit/types.ts
- tests/api/inquiry-qualification-route.test.ts
- tests/e2e/manual-qualification.spec.ts
- tests/integration/qualification-persistence.test.ts

## Change Log

- 2026-06-18: Created ready-for-dev story context for Story 2.1.
- 2026-06-18: Applied Party Mode hardening patches for routing precedence, atomic persistence, audit metadata, actor/status semantics, config-version binding, stale-save guards, and test coverage.
- 2026-06-18: Implemented canonical qualification/routing contract schemas and deterministic config-bound draft helper.
- 2026-06-18: Added qualification/field/route-result persistence models, migration, repositories, and inquiry lookup/status repository support.
- 2026-06-18: Implemented manual qualification service, deterministic routing/status decisions, stale-save guard, and qualification/routing audit event schemas.
- 2026-06-18: Added nested qualification API, compact staff proof UI, inquiry-list qualification summaries, Prisma integration coverage, and Playwright manual qualification smoke tests.
- 2026-06-19: Resolved code-review findings and moved Story 2.1 to done after full verification.

## Open Questions

- None blocking. Use the seeded `generic-operations-demo@1.0.0` values for the first implementation and tests. Durable records may allow nullable actor ids until staff authentication exists, but the proof UI/API path should normalize missing auth to bounded `staff`/`demo-staff` metadata.
