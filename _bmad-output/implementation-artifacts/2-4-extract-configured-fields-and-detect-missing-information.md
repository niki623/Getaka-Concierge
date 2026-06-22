---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.4: Extract Configured Fields and Detect Missing Information

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a staff user,
I want the system to extract known details and identify missing required fields,
so that routine inquiries can move forward and incomplete inquiries can be handled clearly.

## Acceptance Criteria

1. Given an inquiry has a snapshotted business configuration and a current accepted primary category suggestion from the newest `InquiryAiQualificationResult`, when field extraction runs, then the system extracts known details only into fields configured for that business configuration version, and each extracted field retains value mode, confidence, source, and rationale metadata.
2. Given required field rules exist for the selected primary category, when extraction completes, then the system identifies the required fields that remain missing, exposes deterministic `missingFieldKeys`, `isComplete`, `followUpReady`, and `commitmentReady` values, and records those readiness values as reviewable suggestion data.
3. Given the inquiry contains enough information for qualified follow-up but not enough for quotation, technical advice, schedule commitment, procurement, or service-resolution promises, when missing information is evaluated, then the system allows follow-up readiness to differ from commitment readiness and preserves enforced human review for unsupported customer-facing commitments.
4. Given the active/default configuration changes after inquiry capture, when extraction runs, then the system uses only the inquiry's captured `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion`; field keys, required-field rules, route targets, hold reasons, and escalation rules from another config version must reject the candidate.
5. Given extraction output is accepted or rejected, when persistence completes, then canonical `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, `Inquiry.status`, owner/workflow, assignment mode, and confirmed route state remain unchanged; only `InquiryAiQualificationResult` and existing AI qualification events may be affected.
6. Given extraction runs more than once for the same inquiry, when each run completes, then each accepted run creates a new historical AI qualification result, current-result lookup returns the newest result, and rejected/failed attempts remain auditable without becoming the base for a later extraction.
7. Given persistence, event recording, or result-state validation fails, when extraction aborts, then no partially current AI result or canonical state mutation remains visible.

## Tasks / Subtasks

- [x] Add a config-bound field extraction execution boundary. (AC: 1, 2, 3, 4, 5, 6, 7)
  - [x] Add a focused module such as `src/server/ai-enrichment/field-extraction.ts`, exported through `src/server/ai-enrichment/index.ts`.
  - [x] Add `extractConfiguredFieldsForInquiry(inquiryId, options)` or an equivalent service entry point under `src/server/ai-enrichment`.
  - [x] Load the inquiry through `InquiryRepository.findById`, then load the exact `BusinessConfigVersion` using the inquiry's snapshotted key, version, and id.
  - [x] Load the current AI qualification result through `AiQualificationRepository.findCurrentByInquiryId` only; do not search historical results for an older accepted fallback.
  - [x] Require that newest/current result to be accepted and to contain a `primaryCategoryKey` that exists in the inquiry's snapshotted config; if absent, rejected, failed, or wrong-config, return a conflict such as `classification_required_first` and do not persist an extraction candidate.
  - [x] Use the current accepted result as the base suggestion, then replace or enrich only `extractedFields`, `missingFieldKeys`, readiness metadata, extraction confidence/rationale, and bounded review/risk metadata through the existing AI qualification contract.
  - [x] Preserve accepted classification data from the base result, including primary category, secondary tags, advisory route target, assignment/workflow suggestions, owner hints, and classification rationale unless a bounded extraction rationale summary is explicitly additive.
  - [x] Do not classify against the active/default config and do not infer a new primary category in this story.
- [x] Introduce an extraction adapter seam and deterministic demo implementation without production OpenAI access. (AC: 1, 2, 3, 4)
  - [x] Define a small adapter interface such as `InquiryFieldExtractionAdapter` that receives the inquiry, snapshotted business configuration, selected primary category, required field keys, bounded message text, sender/channel metadata, and attachment references.
  - [x] Define an explicit candidate shape before mapping into `AiQualificationOutput`:
    - `extractedFields: AiQualificationFieldSuggestion[]`
    - `fieldRationale: string`
    - `fieldConfidence?: number`
    - optional `riskFlags` or `reviewReasonKeys` that must map to configured hold/escalation keys.
  - [x] Implement a deterministic/demo adapter such as `ConfigKeywordFieldExtractionAdapter`; it may use bounded regex/keyword heuristics for email, phone-like contact details, timelines, site/location phrases, request type, issue/scope phrases, and attachment-reference presence.
  - [x] The adapter may propose field values, source snippets, confidence, and review signals; the service/mapping layer must validate config keys, field types, missing-field coverage, confidence, risk keys, and unsafe commitments.
  - [x] Source and rationale must be bounded to inquiry text, sender/channel metadata, and attachment metadata; do not infer from attachment contents or unavailable connector data.
  - [x] Tests may use fake adapters for deterministic extraction cases across `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - [x] Do not require `OPENAI_API_KEY`, network access, prompt building, streaming, retries, queues, or background jobs for this story.
- [x] Replace the Story 2.3 conservative missing-field placeholder with real extraction mapping. (AC: 1, 2, 3, 5, 7)
  - [x] Ensure extraction builds a full `AiQualificationOutput` candidate and persists through `validateAndSaveAiQualificationOutput`; do not create a second suggestion persistence path.
  - [x] Populate `extractedFields` only with fields present in `BusinessConfiguration.fieldDefinitions` for the inquiry snapshot.
  - [x] Use `valueMode: "provided"` only when a bounded value exists and matches the configured field type.
  - [x] Use `valueMode: "not_applicable"` only with a bounded rationale; unexplained not-applicable required fields must reject through the existing validator.
  - [x] Do not emit `valueMode: "missing"` entries merely to mirror absent required fields; use `missingFieldKeys` as the source of truth for missing information unless a future contract explicitly needs per-field missing suggestions.
  - [x] Compute `missingFieldKeys` from the selected category's `requiredFieldRules`: a required field is missing unless it is provided with a usable value above the configured/default field-confidence floor or marked not applicable with rationale.
  - [x] A provided field must never also appear in `missingFieldKeys`; keep the existing rejection behavior.
  - [x] Keep `available_documents_or_media` reference-only: mark it provided only from attachment references or explicit document/media presence language, and state in rationale that file contents were not processed.
  - [x] Do not infer photo/document contents, OCR text, measurements, design facts, technical facts, or uploaded-file meaning from attachment references.
- [x] Preserve safety and readiness semantics without drifting into follow-up generation, status changes, or routing policy. (AC: 2, 3, 5)
  - [x] Missing required fields must enforce staff review and include `missing_required_fields` in review semantics through the existing validation path.
  - [x] Accepted extraction with missing required fields must be clearly incomplete in the saved AI result and route/API response through `missingFieldKeys` and `isComplete: false`.
  - [x] Story 2.4 must not update `Inquiry.status`; if `validateAndSaveAiQualificationOutput` currently changes status for missing fields, add an extraction-safe option or shared helper path that suppresses status mutation while preserving AI result persistence and AI audit events.
  - [x] Compute `followUpReady` separately from `commitmentReady`: staff follow-up may be ready when enough bounded contact/request context exists to ask for remaining details, but `commitmentReady` is false while required fields are missing or unsafe commitment risks exist.
  - [x] Commitment-related, technical, commercial, urgent, sensitive, or low-confidence signals must remain human-review risks even if all follow-up fields are present.
  - [x] `suggestedNextStep` may remain an internal note summarizing extraction/missing-field state. Do not generate customer-facing follow-up prompts; that belongs to Story 2.5.
  - [x] `suggestedRoute` remains advisory and must continue to match the configured route rule for the selected category when a route target is present.
  - [x] Do not call `saveManualQualification`, write canonical qualification/route records, or update inquiry workflow/status state from extraction.
- [x] Add a thin proof API for running field extraction. (AC: 1, 2, 3, 4, 5, 6, 7)
  - [x] Add `POST /api/inquiries/[inquiryId]/field-extraction` or a clearly named sibling route.
  - [x] Keep route handlers thin: parse JSON, call the extraction service, and map bad request, not-found, and conflict errors to safe JSON responses.
  - [x] Response body should expose the saved result id, validation status, enforced review flag, primary category, extracted fields, `missingFieldKeys`, `isComplete`, `followUpReady`, `commitmentReady`, confidence/rationale, risk/review keys, suggested route target, config version, and the read-only current inquiry status.
  - [x] Failure cases must include unknown inquiry, newest/current AI result missing or not accepted, missing/wrong-config primary category, unresolvable config snapshot, wrong-config fields, malformed request, invalid field value type, duplicate field keys, missing/extracted contradiction, unsafe commitment text, rerun behavior, and atomic persistence/event failure behavior.
  - [x] Preserve existing `GET`/`POST /api/inquiries/[inquiryId]/ai-qualification` and `POST /api/inquiries/[inquiryId]/classification` behavior unless a shared helper is worth extracting.
  - [x] Quote bracketed route paths in shell commands, for example `'src/app/api/inquiries/[inquiryId]/field-extraction/route.ts'`.
  - [x] Do not add UI unless a minimal proof surface is needed. If UI is added, show extracted fields as suggested data, not current truth.
- [x] Record audit metadata without expanding into Story 2.7. (AC: 1, 2, 3, 5, 6, 7)
  - [x] Reuse existing `ai_qualification_validated` and `ai_qualification_rejected` events emitted by `validateAndSaveAiQualificationOutput`; Story 2.4 should not emit or depend on `status_changed` events because it does not change `Inquiry.status`.
  - [x] Ensure accepted-event metadata continues to include inquiry id, actor/source, config version id/key/version, contract version, primary category, confidence, missing field keys, `isComplete`, `followUpReady`, `commitmentReady`, risk flag keys, suggested route target, enforced review flag, and bounded rationale summary.
  - [x] If extraction needs a source marker, use `candidateSource: "ai_adapter"` and bounded actor labels rather than adding a new event type.
  - [x] Rejected candidates must store bounded validation issues and a human-actionable failure reason.
  - [x] Do not create a parallel audit repository or the full Story 2.7 event suite.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6, 7)
  - [x] Add unit tests for field extraction candidate mapping and missing-field computation.
  - [x] Add adapter tests for deterministic extraction from message text, sender/channel metadata, and attachment references.
  - [x] Add service tests proving extraction loads the inquiry's snapshotted config, uses only the newest/current accepted primary category, refuses older accepted fallback after a newer rejected/failed current result, and ignores active/default config drift.
  - [x] Add service tests proving accepted extraction persists an AI result with extracted fields, missing fields, `isComplete`, `followUpReady`, `commitmentReady`, config version, contract version, enforced review state, and no canonical qualification/route/status mutation.
  - [x] Add tests proving field value type validation for text, number, date, boolean, and attachment-reference field types where available.
  - [x] Add tests proving missing required fields enforce incomplete/review semantics and provided/not-applicable fields cover required fields correctly.
  - [x] Add tests proving low-confidence field candidates may be stored as suggestions but do not satisfy required-field coverage below the configured/default threshold.
  - [x] Add tests proving wrong-config field keys, duplicate field keys, missing/provided contradictions, unsafe next-step text, and unsupported risk keys reject as bounded validation failures.
  - [x] Add tests proving attachment references do not imply file contents were processed.
  - [x] Add tests proving each accepted rerun creates a new historical AI result, preserves previous classification/extraction results, and returns the newest result as current while rejected/failed attempts remain auditable and cannot be used as the next extraction base.
  - [x] Add injected failure tests proving persistence, event recording, and result-state failures do not leave a partially current result or mutate canonical inquiry state.
  - [x] Add API tests for the proof route: happy path, unknown inquiry, no accepted current classification, unresolvable config snapshot, wrong field vocabulary, invalid field value type, missing-field-only incomplete case, malformed request, atomic failure, and rerun behavior.
  - [x] Add conditional Prisma integration tests under `TEST_DATABASE_URL` only if durable behavior changes beyond existing `InquiryAiQualificationResult`; skip cleanly when absent.
  - [x] Add Playwright coverage only if visible UI changes are added.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` only if Playwright-visible UI changes are included.

### Review Findings

- [x] [Review][Patch] Do not fabricate required issue/request fields from the category key [src/server/ai-enrichment/field-extraction.ts:856]
- [x] [Review][Patch] Expand commitment-risk detection to cover estimate, installation-date, service-resolution, commercial, and sensitive language [src/server/ai-enrichment/field-extraction.ts:679]
- [x] [Review][Patch] Recompute extraction review state on rerun instead of carrying forward the previous AI result review flag [src/server/ai-enrichment/field-extraction.ts:263]
- [x] [Review][Patch] Reject extraction outputs that use `valueMode: "missing"` or mark a not-applicable field as missing [src/server/ai-enrichment/service.ts:330]
- [x] [Review][Patch] Reject or sanitize attachment-reference suggestions that claim unprocessed file contents, OCR, measurements, diagnosis, or design facts [src/server/ai-enrichment/service.ts:504]
- [x] [Review][Patch] Use the same readiness computation for persisted audit metadata as the extraction service response [src/server/ai-enrichment/service.ts:719]
- [x] [Review][Patch] Keep the field-extraction proof API response compact instead of returning full inquiry, AI result, and validation objects [src/app/api/inquiries/[inquiryId]/field-extraction/route.ts:25]
- [x] [Review][Patch] Recheck the current AI result before saving extraction so stale classifications cannot be used after adapter work [src/server/ai-enrichment/field-extraction.ts:186]
- [x] [Review][Defer] Add staff access controls before exposing proof APIs [src/app/api/inquiries/[inquiryId]/field-extraction/route.ts:13] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Epic 1 is complete and Epic 2 is in progress in `_bmad-output/implementation-artifacts/sprint-status.yaml`.
- Story 2.1 is `done` and established canonical manual qualification, deterministic no-AI routing, route/hold status semantics, and manual proof UI/API.
- Story 2.2 is `done` and established the strict AI qualification contract, config-bound validation, separate AI result persistence, rejection handling, audit events, and proof API for supplied candidate output.
- Story 2.3 is `done` and established config-snapshot-bound advisory classification, a deterministic classifier adapter seam, `POST /api/inquiries/[inquiryId]/classification`, and historical AI result reruns.
- The working tree is dirty because Epic 2 implementation files are present but not all committed. Treat them as required local baseline context and do not revert unrelated work.
- Current git `HEAD` during story creation is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`).
- No `project-context.md` exists in this checkout; use planning artifacts, implementation artifacts, and live source files as project context.
- Installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.

### Previous Story Intelligence To Preserve

- `src/server/qualification` owns canonical staff/policy-confirmed qualification, structured field values, missing fields, manual/rule-based/staff-confirmed assignment modes, and deterministic no-AI route/hold results.
- `InquiryQualification` is the current canonical snapshot. `InquiryRouteResult` records canonical route/hold outcomes. Field extraction suggestions must not be written into either model unless a future staff/policy confirmation flow explicitly promotes them.
- `src/server/ai-enrichment` owns AI suggestion validation and persistence. Story 2.4 should extend this boundary instead of creating another suggestion store.
- `validateAndSaveAiQualificationOutput` already loads the inquiry, loads the exact config snapshot, validates controlled vocabulary and field types, persists accepted/rejected AI results, updates staff-review status when required, and emits audit events atomically.
- Story 2.2 review hardening fixed route/category mismatch validation, required-field semantics, duplicate risk keys, bounded config keys, field-type checks, unsafe next-step scanning, rejected-result summary hygiene, deterministic current-result reads, guarded status updates, pre-write JSON validation, result-state invariants, malformed API envelopes, invalid confidence failure reasons, and audit timestamp consistency. Do not reintroduce these issues.
- Story 2.3 deliberately used `extractedFields: []` and category-required fields in `missingFieldKeys` as a classification-only placeholder. Story 2.4 replaces that placeholder with real extraction and precise missing-field detection.
- Story 2.3 persisted every run as a new `InquiryAiQualificationResult`; Story 2.4 must keep that history model for extraction reruns.
- The current proof API at `/api/inquiries/[inquiryId]/classification` is for classification execution. Field extraction should be a sibling proof path or a clearly separated service path, not a rewrite of canonical qualification.

### Story 2.4 Implementation Shape

The desired shape is:

1. `extractConfiguredFieldsForInquiry(inquiryId, options)` loads the inquiry and exact config snapshot.
2. The service loads the current AI result for the inquiry by calling `AiQualificationRepository.findCurrentByInquiryId(inquiryId)` and requires that newest result to be accepted before reading its `primaryCategoryKey`, secondary tags, confidence/rationale, advisory route, risks, and review state as the base suggestion.
3. The service passes bounded inquiry text, sender/channel metadata, attachment references, config field definitions, and required field keys for the selected primary category to an extraction adapter.
4. The adapter returns field suggestions and optional review/risk signals.
5. The service validates that the base `primaryCategoryKey` exists in the inquiry snapshot, then massages the adapter suggestions into a complete `AiQualificationOutput` by copying the base classification data and replacing/enriching only extraction-owned fields and metadata.
6. The service recomputes `missingFieldKeys`, `isComplete`, `followUpReady`, and `commitmentReady`, then persists through `validateAndSaveAiQualificationOutput` with extraction-safe status suppression.
7. Accepted results become reviewable AI suggestion records with extracted and missing field data; rejected results become bounded validation-failure records.
8. Canonical qualification, deterministic route state, and `Inquiry.status` remain untouched.

`extractConfiguredFieldsForInquiry` should return the saved `InquiryAiQualificationResult`, validation status, enforced review flag, read-only current inquiry status, `missingFieldKeys`, `isComplete`, `followUpReady`, `commitmentReady`, and config version used for the run. It should not fall back to an older accepted result after a newer rejected/failed current result, and it should not expose adapter output as trusted unless it has passed the Story 2.2 validation path.

If the current result is missing, rejected, failed, or has no snapshot-valid `primaryCategoryKey`, return a conflict such as `classification_required_first`. Do not persist a new extraction candidate in that case; the inquiry needs classification rerun or human handling before field extraction.

### Extraction Candidate Contract

Use this shape or a close equivalent before mapping into `AiQualificationOutput`:

```ts
type InquiryFieldExtractionCandidate = {
  extractedFields: AiQualificationFieldSuggestion[];
  fieldRationale: string;
  fieldConfidence?: number;
  reviewReasonKeys?: string[];
  riskFlags?: AiQualificationRiskFlag[];
};
```

Contract rules:

- `fieldKey` values must validate against the inquiry's snapshotted config version.
- `extractedFields` must not contain duplicate `fieldKey` values.
- `valueMode: "provided"` requires a usable, bounded value and must match the configured field type.
- `valueMode: "not_applicable"` requires a bounded rationale and may cover a required field.
- `valueMode: "missing"` should not be emitted merely to duplicate `missingFieldKeys`; prefer `missingFieldKeys` as the source of truth for missing information.
- A `provided` required-field candidate below `config.confidencePolicy.staffReviewBelowConfidence` may be stored as suggestion data, but it must not satisfy required-field coverage.
- `sourceText` should be a bounded snippet from the normalized/original message or a bounded description of inquiry metadata/attachment reference. Do not store raw prompts, raw model output, file contents, OCR text, or inferred attachment facts.
- Adapter-provided review/risk keys must validate against configured hold reasons or escalation rules.

### Missing-Field Computation

For the selected primary category:

- Load `requiredFieldRules.find(rule => rule.categoryKey === primaryCategoryKey)?.fieldKeys ?? []`.
- A required field is covered when the accepted output has:
  - a `provided` field with a non-empty value that matches its configured field type and meets the configured/default field-confidence floor, or
  - a `not_applicable` field with a bounded rationale.
- A required field is missing when it is not covered.
- `missingFieldKeys` should be sorted or otherwise deterministic.
- Optional configured fields may be extracted and stored, but missing-field detection applies only to required fields for the selected primary category.
- Unknown field keys must reject through the existing validation path.
- A field cannot be both provided and missing.
- Do not treat extraction-level incompleteness as validation failure by itself. An incomplete extraction can still be an accepted AI suggestion with `missingFieldKeys` populated and enforced review semantics.

### Readiness And Safety Semantics

- `isComplete` is true only when `missingFieldKeys.length === 0`.
- `followUpReady` is about whether staff have enough bounded contact/request context to safely ask for remaining details; it may be true even when `isComplete` is false, but it must remain false when contact/request context is too vague to continue.
- `commitmentReady` is stricter: it is false while required fields are missing, field confidence is below the configured/default floor, or quote, pricing, technical advice, procurement, installation date, compliance, service-resolution, urgent, sensitive, technical, or commercial language is present.
- `humanReviewRequired` from adapter output remains advisory. The persisted `enforcedHumanReviewRequired` is still computed by validation, confidence thresholds, risk flags, missing fields, and unsafe commitment checks.
- Story 2.4 must not change lifecycle status behavior. If the shared AI validation path would update `Inquiry.status` for review-required AI output, add an extraction-scoped suppression option while keeping the same atomic AI result and event persistence path.
- Missing-field-only accepted extraction should remain an accepted AI result, not a failed extraction and not a canonical status transition.

### Current Result And Failure Semantics

- `findCurrentByInquiryId` is the only current-result lookup for extraction. The service must inspect that newest record's `validationStatus`; it must not scan history for a more convenient accepted result.
- An accepted extraction with `missingFieldKeys.length > 0` is still a successful accepted AI suggestion and may become the newest current result. Incomplete extraction is not failed extraction.
- A rejected or failed extraction attempt remains auditable, but it must not be used as a base classification for another extraction. If it is the newest/current result, return `classification_required_first` or an equivalent conflict.
- `validateAndSaveAiQualificationOutput` or the shared persistence helper must remain atomic for extraction: result persistence, event persistence, and any suppressed status path should commit together or roll back together.
- Failure paths must not update `Inquiry.status`, canonical qualification records, route records, owner/workflow fields, assignment mode, or confirmed route state.

### Concrete Seed Configuration Values To Use In Tests

Use `generic-operations-demo@1.0.0` as the default fixture unless a test explicitly proves non-default config binding.

Configured fields include:

- `customer_or_organization` (`text`, sensitive)
- `contact_details` (`text`, sensitive)
- `request_type` (`text`)
- `site_or_location` (`text`, sensitive)
- `current_stage` (`text`)
- `needs_or_issue_description` (`text`)
- `timeline_or_urgency` (`text`)
- `available_documents_or_media` (`attachment_reference`, sensitive)
- `stakeholders_involved` (`text`, sensitive)
- `preferred_follow_up_channel` (`text`, sensitive)

Required field examples:

- `service_job_request`: `customer_or_organization`, `contact_details`, `site_or_location`, `needs_or_issue_description`, `timeline_or_urgency`, `preferred_follow_up_channel`.
- `project_inquiry`: `customer_or_organization`, `contact_details`, `site_or_location`, `current_stage`, `needs_or_issue_description`, `timeline_or_urgency`, `available_documents_or_media`, `stakeholders_involved`, `preferred_follow_up_channel`.
- `general_inquiry`: `customer_or_organization`, `contact_details`, `preferred_follow_up_channel`.
- `human_escalation`: `customer_or_organization`, `contact_details`, `needs_or_issue_description`.

Use `home-services-demo@1.0.0` for snapshot-binding tests. It adds home-service fields such as `property_type` and `equipment_or_area`; generic field/category assumptions must not leak into home-services extraction.

Useful fixture cases:

- `"Acme needs a service visit at Warehouse 2 next week. Email mara@example.com."` for `service_job_request`: extracts customer, contact, location, issue/request, timeline, preferred follow-up channel; missing fields should be empty.
- `"Hi, I need help with a job next week. Can someone give me a quote?"` for `project_inquiry` or `sales_product_inquiry`: extracts timeline and needs/request text, but leaves contact/site/scope fields missing and keeps commitment review semantics.
- A message with an attachment reference and text like `"photos attached"`: may extract `available_documents_or_media` as an attachment reference, but rationale must say contents were not processed.
- A home-services repair inquiry should use `repair_request` plus `equipment_or_area`/`property_type` vocabulary where applicable and must reject generic-only category or route assumptions if the inquiry snapshot is home services.

### Current Files To Read Before Editing

- `src/server/ai-enrichment/schema.ts`
  - Current state: strict v1 AI qualification contract, field suggestion schema, missing-field arrays, result-state invariants, failure reasons, candidate sources, and authority metadata.
  - This story changes: likely no schema migration if `AiQualificationFieldSuggestion` already fits extraction; add helper types only if needed.
  - Preserve: strict root object, bounded arrays/text, duplicate detection, accepted/rejected record invariants, and authority boundaries.
- `src/server/ai-enrichment/service.ts`
  - Current state: validates and persists supplied AI contract output against the inquiry's snapshotted config; already validates field keys, field types, required-field coverage, missing/provided contradictions, risk keys, unsafe next steps, and guarded status updates.
  - This story changes: may add shared helpers for extraction readiness, low-confidence field coverage, and an extraction-scoped option that suppresses `Inquiry.status` mutation while preserving the atomic AI result plus event persistence path.
  - Preserve: invalid output cannot mutate canonical qualification or route data; atomic save-with-events remains the only persistence path.
- `src/server/ai-enrichment/classification.ts`
  - Current state: config-bound classification execution, deterministic adapter, classification candidate mapping into `AiQualificationOutput`, conservative `extractedFields: []`, and required fields as all missing.
  - This story changes: add extraction service/module or extend mapping to include extracted fields from a separate extraction step.
  - Preserve: config snapshot loading, candidate validation through `validateAndSaveAiQualificationOutput`, advisory route semantics, and rerun history.
- `src/server/ai-enrichment/repository.ts`
  - Current state: in-memory and Prisma AI qualification repositories, current-result ordering, accepted/rejected invariants, defensive cloning, and atomic save-with-events.
  - This story changes: probably none unless response/read helpers are needed.
  - Preserve: newest-result ordering by sequence/time, rejection summary hygiene, and rollback behavior when result/event/status persistence fails.
- `src/server/ai-enrichment/types.ts`
  - Current state: persistence inputs and repository interfaces for AI result history.
  - This story changes: add extraction service/adapter types if not colocated in the new module.
  - Preserve: repository contract and atomic save-with-events behavior.
- `src/app/api/inquiries/[inquiryId]/classification/route.ts`
  - Current state: proof route for classification execution with compact saved-candidate response.
  - This story changes: use as the route-handler pattern for field extraction.
  - Preserve: safe JSON error mapping and compact summaries.
- `src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts`
  - Current state: GET current AI suggestion and POST supplied candidate-output proof route.
  - This story changes: do not modify unless extracting shared response helpers is worth it.
  - Preserve: malformed envelopes return 400 and do not persist results.
- `src/server/configuration/schema.ts`
  - Current state: validates categories, field definitions, required field rules, route targets, routing rules, hold reasons, escalation rules, confidence policy, and approved guidance.
  - This story changes: extraction consumes this config shape; do not bypass it.
  - Preserve: active/default semantics, cross-reference validation, and no Allied-specific leakage.
- `src/server/configuration/seed-data.ts`
  - Current state: owns real seeded field vocabulary and required-field rules for `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - This story changes: tests should use these configs through repository/service fixtures.
  - Preserve: no hard-coded generic-only extraction logic.
- `src/server/qualification/schema.ts`
  - Current state: canonical manual qualification missing-field computation, field value normalization, deterministic no-AI routing, and status/route consistency.
  - This story changes: reuse semantics mentally or through shared helpers only if the boundary stays clean.
  - Preserve: canonical schema remains staff/policy-confirmed; do not import AI suggestion authority into it.
- `prisma/schema.prisma`
  - Current state: `InquiryAiQualificationResult` stores accepted/rejected AI suggestions, `extractedFields` JSON, `missingFieldKeys`, summary columns, and sequence-based current-result ordering.
  - This story changes: no migration expected unless implementation proves the existing model cannot store extraction data.
  - Preserve: `InquiryQualification` and `InquiryRouteResult` remain canonical.
- `src/server/status-audit/schema.ts`
  - Current state: validates foundational, manual qualification, route/hold/status, and AI qualification event metadata.
  - This story changes: likely none.
  - Preserve: strict metadata validation and no raw prompt/model/customer-message duplication in events.
- Tests to extend:
  - `src/server/ai-enrichment/service.test.ts`
  - `src/server/ai-enrichment/classification.test.ts`
  - `src/server/ai-enrichment/classification-mapping.test.ts`
  - new `src/server/ai-enrichment/field-extraction.test.ts`
  - new `src/server/ai-enrichment/field-extraction-mapping.test.ts` if useful
  - new `tests/api/inquiry-field-extraction-route.test.ts`
  - `tests/integration/ai-qualification-persistence.test.ts` only if durable persistence behavior changes.

### Recommended New Files

- `src/server/ai-enrichment/field-extraction.ts`
- `src/server/ai-enrichment/field-extraction.test.ts`
- `src/server/ai-enrichment/field-extraction-mapping.test.ts` if mapping complexity justifies a split
- `src/app/api/inquiries/[inquiryId]/field-extraction/route.ts`
- `tests/api/inquiry-field-extraction-route.test.ts`

Only add migration, UI, integration, or e2e files if the implementation adds durable schema changes or visible staff-facing behavior.

### Scope Boundaries

- Do not build Story 2.5 safe follow-up guidance generation. Internal next-step notes are allowed only as bounded review metadata.
- Do not apply deterministic routing policy over AI output; that belongs to Story 2.6.
- Do not record the full qualification/routing event suite beyond existing AI validation/rejection events; that belongs to Story 2.7.
- Do not build Epic 3 queue/detail correction UX, route override UI, saved views, reporting, role permissions, bulk actions, or staff assignment flows.
- Do not overwrite `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, owner/workflow, assignment mode, route decision, confirmed route target, or staff-confirmed category.
- Do not update `Inquiry.status` from Story 2.4 extraction, even when missing fields or human-review semantics are present.
- Do not store raw prompt text, raw model responses, unbounded adapter traces, file contents, OCR output, or raw connector payloads.
- Do not infer attachment contents from attachment references.
- Do not add dependency or framework upgrades. Keep Prisma on installed `6.19.3` and TypeScript on installed `5.9.3` for this story.
- Do not introduce live OpenAI calls, prompt construction, API key handling, streaming UI, background jobs, retries, queues, or model-selection UI.

### Latest Technical Notes

- Current installed versions: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.
- npm metadata checked on 2026-06-19: Next `16.2.9`, React `19.2.7`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, OpenAI SDK `6.44.0`, Prisma `7.8.0`, and TypeScript `6.0.3`.
- Prisma `7.8.0` and TypeScript `6.0.3` are major-version upgrades relative to the repo; do not upgrade them in this story.
- Official OpenAI Structured Outputs guidance still emphasizes strict schema adherence through `json_schema` / `text.format`, root-object schemas, required fields, and strict mode. Story 2.4 should not bypass the existing strict Zod contract even though no live OpenAI call is in scope. Source: https://developers.openai.com/api/docs/guides/structured-outputs
- The repo does not currently install `openai`. Adding it is out of scope unless a later story intentionally implements a live adapter and keeps all tests no-key/no-network.

### Testing Requirements

- Use in-memory repositories for fast unit, service, and API tests.
- Seed real configuration values through `seedBusinessConfigurations`; do not build fake configs that skip schema validation.
- Prove extraction output is bound to the inquiry's snapshotted config version, including after active/default config drift.
- Prove extraction requires the newest/current AI result to be accepted with a snapshot-valid primary category, and fails safely without older accepted fallback when none exists.
- Prove accepted extraction persists an AI result with contract/config version, extracted field suggestions, missing field keys, `isComplete`, `followUpReady`, `commitmentReady`, enforced review state, and no canonical qualification/route/status mutation.
- Prove rejected extraction records bounded failure/review metadata and does not confirm a route.
- Prove field type validation and required-field coverage for provided, missing, low-confidence provided, and not-applicable fields.
- Prove attachment-reference extraction does not imply file contents were processed.
- Prove commitment-related extraction keeps staff-review semantics even when follow-up fields are complete.
- Prove rerun behavior: new historical result for each accepted run, previous results retained, newest result current, and rejected/failed attempts auditable but not usable as extraction base.
- Prove failure atomicity by injecting result persistence, event persistence, and status-update failures where supported; no partially current AI result or canonical state mutation should remain visible.
- Keep conditional Prisma tests behind `TEST_DATABASE_URL`; delete AI qualification rows before deleting inquiries in teardown.
- Run `npm run test:e2e` only if a visible proof UI is added or changed.

### Required Test Evidence

Before moving the story to review, the implementation must show evidence for:

- Happy path: accepted extraction for a service inquiry fills required fields, leaves `missingFieldKeys` empty, reports `isComplete: true`, preserves advisory route, and does not mutate canonical qualification/route/status.
- Partial extraction: known details are stored with source/confidence, missing required fields are listed exactly, `isComplete: false` is reported, follow-up readiness is computed separately from commitment readiness, and review semantics are enforced.
- Required-field coverage: not-applicable with rationale covers a required field; missing rationale rejects.
- Low-confidence field: provided field below the configured/default threshold may remain suggestion data but does not cover a required field.
- Field type validation: wrong type for configured field rejects through bounded validation issues.
- Attachment references: document/media presence can be captured as reference-only; no file content or OCR facts are inferred.
- Commitment request: quote/timing/technical/procurement/service-resolution language keeps staff review even when required follow-up fields are present.
- Snapshot drift: active/default config changes after inquiry capture, old snapshot still controls field vocabulary and required rules.
- Wrong config output: generic field/category assumptions are rejected for a home-services inquiry and vice versa.
- Current classification required: missing/rejected/failed current AI result, missing primary category, or primary category absent from the snapshot returns conflict and does not persist extraction.
- Existing canonical qualification: extraction persists separately and leaves `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, and `Inquiry.status` unchanged.
- Rerun extraction: two accepted historical AI qualification results exist; newest accepted result is current, and rejected/failed attempts remain auditable but cannot be used as the base for the next extraction.
- Failure atomicity: injected persistence/event/status failures leave no partially current AI result and no canonical mutation.
- API proof route: success, inquiry not found, no accepted current classification, unresolvable config snapshot, wrong vocabulary, invalid field type, malformed request, atomic failure, and rerun behavior.

### Acceptance Test Matrix

| Case | Input | Expected result |
| --- | --- | --- |
| Complete service extraction | Generic-config `service_job_request` inquiry with customer, contact, location, issue, timeline, and follow-up channel | Accepted AI result with provided configured fields, empty `missingFieldKeys`, `isComplete: true`, advisory `service_operations` route target, no canonical/status mutation. |
| Vague quote inquiry | Message asks for help/job/quote next week with few details | Accepted suggestion extracts available timeline/request language, lists exact missing required fields, sets `isComplete: false`, computes follow-up readiness separately, and keeps commitment risk review. |
| Required not applicable | Adapter marks a required field `not_applicable` with rationale | Accepted if config-valid and rationale is bounded; missing list excludes that field. |
| Not applicable without rationale | Adapter marks required field `not_applicable` with blank/null rationale | Rejected with `missing_required_output`; canonical state remains unchanged. |
| Low-confidence provided field | Adapter provides a required field value below `staffReviewBelowConfidence` | Value may persist as suggestion data, but required field remains in `missingFieldKeys`; review semantics apply. |
| Missing/provided contradiction | Same field is provided and listed missing | Rejected with bounded validation issue. |
| Wrong field type | Adapter provides boolean/number/date-incompatible value for configured field type | Rejected; failure remains bounded and canonical state unchanged. |
| Attachment reference | Inquiry has attachment references or explicit document/media mention | May store `available_documents_or_media` as provided reference-only; rationale states contents were not processed. |
| Attachment overreach | Adapter infers dimensions, design, diagnosis, or file contents from attachment reference | Rejected or sanitized; no unprocessed file-content claim persists. |
| Commitment complete fields | Required follow-up fields are present but customer asks for quote/date/technical decision | Missing fields may be empty, but risk/review semantics still enforce staff review and no customer-facing commitment. |
| Config snapshot drift | Inquiry created under generic config, default later changes to home services | Extraction still validates only against `generic-operations-demo@1.0.0`. |
| Home services config | Inquiry snapshotted to `home-services-demo@1.0.0` | Extraction uses home-service field/category vocabulary and rejects generic-only assumptions where keys differ. |
| No current accepted classification | Current AI result is missing, rejected, failed, or lacks a snapshot-valid `primaryCategoryKey` | Conflict such as `classification_required_first`; no extraction candidate persists and no older accepted fallback is used. |
| Existing canonical qualification | Inquiry already has manual qualification, route result, and status | Extraction result persists separately and leaves canonical qualification/route/status unchanged. |
| Rerun extraction | Extraction runs twice for one inquiry | Two accepted historical AI qualification results exist; newest result is current; neither run mutates canonical qualification/route/status data. |
| Rejected rerun then extraction | A newer rejected/failed AI result exists after an older accepted classification | Extraction returns conflict and does not use the older accepted result as base. |
| Atomic failure | Repository or event persistence fails during extraction save | No partially current AI result remains visible; inquiry status and canonical records are unchanged. |

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Adapter/mapping/service/API tests prove extraction uses the inquiry snapshot, writes only configured fields, stores value mode/confidence/source/rationale, and persists through `InquiryAiQualificationResult`. |
| AC2 | Mapping/service tests prove required-field rules produce exact `missingFieldKeys`, `isComplete`, `followUpReady`, and `commitmentReady`, incomplete/review semantics are enforced, and provided/not-applicable/low-confidence coverage works. |
| AC3 | Service/API tests prove follow-up readiness and commitment safety are separate: follow-up can be possible while commitment remains blocked, and risk/review remains enforced for quote, technical, timing, procurement, or resolution commitments. |
| AC4 | Service/API tests prove active/default config drift does not change extraction vocabulary or required rules, and wrong-snapshot keys reject. |
| AC5 | Service/repository/API tests prove accepted and rejected extraction candidates leave `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, `Inquiry.status`, owner/workflow, assignment mode, and confirmed route untouched. |
| AC6 | Repository/service/API tests prove accepted extraction runs create historical AI results, current-result lookup returns the newest result, and rejected/failed current results prevent older accepted fallback. |
| AC7 | Repository/service/API tests inject result persistence, event persistence, and status-update failures where supported and prove no partially current AI result or canonical mutation remains visible. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.4-Extract-Configured-Fields-and-Detect-Missing-Information]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Information-Extraction-and-Missing-Detail-Detection]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-and-Human-Confirmation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.3-AI-Enrichment-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#8-AI-Decision-Flow]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#State-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/2-2-define-the-ai-qualification-contract.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-3-classify-inquiries-using-active-business-configuration.md#Dev-Notes]
- [Source: prisma/schema.prisma]
- [Source: src/server/ai-enrichment/schema.ts]
- [Source: src/server/ai-enrichment/service.ts]
- [Source: src/server/ai-enrichment/classification.ts]
- [Source: src/server/ai-enrichment/repository.ts]
- [Source: src/server/configuration/seed-data.ts]
- [Source: src/server/qualification/schema.ts]
- [Source: src/server/status-audit/schema.ts]
- [Source: https://developers.openai.com/api/docs/guides/structured-outputs]

## Dev Agent Record

### Agent Model Used

Codex (GPT-5)

### Debug Log References

- Red phase: `npm test -- src/server/ai-enrichment/field-extraction.test.ts tests/api/inquiry-field-extraction-route.test.ts` failed on missing field extraction module/route as expected.
- Focused verification: `npm test -- src/server/ai-enrichment/field-extraction.test.ts tests/api/inquiry-field-extraction-route.test.ts` passed, 10 tests.
- Shared regression verification: `npm test -- src/server/ai-enrichment src/server/status-audit tests/api/inquiry-ai-qualification-route.test.ts tests/api/inquiry-classification-route.test.ts tests/api/inquiry-field-extraction-route.test.ts` passed, 69 tests.
- Final verification: `npm run typecheck`, `npm run lint`, `npm test`, `npm run db:generate`, and `npm run build` passed. `npm run test:e2e` was not run because this story added no visible UI changes.
- Code review patch verification: `npm test -- src/server/ai-enrichment/field-extraction.test.ts src/server/ai-enrichment/service.test.ts tests/api/inquiry-field-extraction-route.test.ts`, `npm run typecheck`, `npm run lint`, `npm test -- src/server/ai-enrichment src/server/status-audit tests/api/inquiry-ai-qualification-route.test.ts tests/api/inquiry-classification-route.test.ts tests/api/inquiry-field-extraction-route.test.ts`, `npm run db:generate`, `npm test`, and `npm run build` passed. `npm run test:e2e` was not run because this story added no visible UI changes.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Party Mode hardening applied: current-result gate, readiness output contract, no-status-mutation policy, confidence coverage floor, and failure-atomicity evidence added.
- Implemented `extractConfiguredFieldsForInquiry` as a config-snapshot-bound field extraction boundary that requires the newest current accepted AI result, rejects missing/rejected/wrong-config current results without fallback, and persists only through `validateAndSaveAiQualificationOutput`.
- Added `InquiryFieldExtractionAdapter`, deterministic `ConfigKeywordFieldExtractionAdapter`, extraction candidate mapping, required-field missing computation, low-confidence coverage handling, reference-only attachment extraction, and readiness values for `isComplete`, `followUpReady`, and `commitmentReady`.
- Added extraction-safe AI persistence by suppressing inquiry status mutation for field extraction while preserving atomic AI result plus AI audit event persistence.
- Added `POST /api/inquiries/[inquiryId]/field-extraction` as a thin proof API with safe error mapping and compact saved-candidate response fields.
- Extended AI qualification audit metadata with readiness booleans and verified accepted/rejected extraction leaves canonical qualification, route, and inquiry status unchanged.
- Addressed code-review findings: removed category-key fallback extraction, broadened commitment-risk detection, reset review state on extraction reruns, rejected missing-mode and attachment-overreach suggestions, aligned audit readiness with service readiness, compacted the proof API response, and guarded against stale current-result saves.

### File List

- _bmad-output/implementation-artifacts/2-4-extract-configured-fields-and-detect-missing-information.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- src/app/api/inquiries/[inquiryId]/field-extraction/route.ts
- src/server/ai-enrichment/field-extraction.ts
- src/server/ai-enrichment/field-extraction.test.ts
- src/server/ai-enrichment/index.ts
- src/server/ai-enrichment/service.ts
- src/server/status-audit/schema.ts
- src/server/status-audit/schema.test.ts
- tests/api/inquiry-field-extraction-route.test.ts

## Change Log

- 2026-06-19: Created ready-for-dev story context for Story 2.4.
- 2026-06-19: Applied Party Mode hardening for current-result semantics, readiness outputs, status immutability, confidence coverage, and failure atomicity.
- 2026-06-19: Implemented config-bound field extraction service, deterministic adapter, extraction-safe persistence, proof API route, focused tests, readiness audit metadata, and final verification.
- 2026-06-19: Applied code-review patches, reran focused/shared/full verification, and promoted Story 2.4 to done.

## Open Questions

- None blocking. Treat Story 2.4 as a config-bound field extraction and missing-information slice that persists reviewable AI suggestion data and preserves canonical qualification/routing boundaries.
