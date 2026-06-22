---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.2: Define the AI Qualification Contract

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a product team member,
I want AI qualification output to follow a strict structured schema,
so that routing, review, and reporting can rely on validated data instead of free-text AI responses.

## Acceptance Criteria

1. Given an inquiry is ready for qualification, when AI enrichment runs, then the output must include primary category, optional secondary tags, extracted fields, missing fields, confidence, confidence rationale, risk flags, suggested route, human-review flag, and suggested next step or follow-up prompt, and every controlled value must validate against the inquiry's snapshotted business configuration before the output is accepted.
2. Given AI output is rejected, when the system updates the inquiry, then trusted inquiry fields are not overwritten with invalid data, and the inquiry is held for staff review with a bounded, human-actionable validation failure reason.
3. Given AI output is valid, when it is persisted, then it remains reviewable and auditable with contract version, business configuration version, validation status, and candidate source, and it is separate from canonical staff-confirmed values and the deterministic routing decision.

## Tasks / Subtasks

- [x] Define the schema-bound AI qualification contract. (AC: 1, 2, 3)
  - [x] Add a focused server module such as `src/server/ai-enrichment` for AI qualification output schemas, validation helpers, repository types, and service orchestration. Do not put AI-suggestion contracts into `src/server/inquiries`.
  - [x] Define strict Zod schemas and exported TypeScript types for the AI qualification output. Required output fields:
    - `primaryCategoryKey`
    - `secondaryTagKeys`
    - `extractedFields`
    - `missingFieldKeys`
    - `confidence`
    - `confidenceRationale`
    - `riskFlags`
    - `suggestedRoute`
    - `humanReviewRequired`
    - `suggestedNextStep`
  - [x] Keep the schema OpenAI Structured Outputs compatible: root object only, no top-level `anyOf`, all top-level fields required, nullable values for optional semantics, and no unrecognized keys in nested objects.
  - [x] Treat schema presence and business meaning separately: all contract fields are present for Structured Outputs compatibility; optional business values use `null` or empty arrays rather than omitted keys.
  - [x] Define authority semantics for each field: AI-suggested, system-validated, system-enforced, staff/policy-confirmed, or audit-only. `suggestedRoute` and `suggestedNextStep` are AI-suggested only.
  - [x] Bound all free-text fields. Recommended limits: rationale, risk evidence, field source snippets, and suggested next step at 500 chars each; arrays capped to practical MVP limits.
  - [x] Model `suggestedNextStep` as reviewable suggestion data only. It must not be sent to a customer, treated as approved reply text, or confused with Story 2.5 safe follow-up guidance.
  - [x] Include an explicit `contractVersion`, such as `ai_qualification_contract_v1`, in code and persisted records so future prompt or schema changes remain traceable.
- [x] Validate AI output against the inquiry's snapshotted business configuration. (AC: 1, 2, 3)
  - [x] Load the inquiry by id, then load the inquiry's exact `BusinessConfigVersion` using `businessConfigKey`, `businessConfigVersion`, and `businessConfigVersionId`.
  - [x] Validate `primaryCategoryKey` and every `secondaryTagKeys` value against that config version's categories.
  - [x] Validate every extracted and missing field key against that config version's field definitions.
  - [x] Validate suggested route target keys against that config version's route targets when present.
  - [x] Validate risk or hold reason keys against that config version's hold reasons or escalation rules. Do not invent non-configured hold reasons.
  - [x] Reject output when it references a category, field, route target, hold reason, or config version that does not belong to the inquiry snapshot.
  - [x] Reject output when `missingFieldKeys` contradict required fields and extracted fields for the selected primary category.
  - [x] Reject output when confidence is outside `0..1`, confidence rationale is blank, duplicate keys are present, or secondary tags repeat the primary category.
  - [x] Apply closed confidence semantics from the inquiry's config snapshot. At minimum:
    - confidence below `humanEscalationBelowConfidence` forces staff review/escalation semantics.
    - confidence below `staffReviewBelowConfidence` forces `humanReviewRequired: true`.
    - confidence at or above `autoRouteMinConfidence` may be eligible for later routing policy, but this story still only stores a suggestion.
  - [x] Treat the AI-provided `humanReviewRequired` as a request, not the source of authority. The service must compute and persist an enforced review flag from validation outcome, confidence thresholds, risk flags, missing fields, and unsafe commitment signals.
- [x] Persist valid AI qualification output separately from canonical qualification. (AC: 3)
  - [x] Add a Prisma model such as `InquiryAiQualificationResult` or a clearly equivalent name. Do not reuse `InquiryQualification` for AI suggestions.
  - [x] Store the inquiry id, business config version id/key/version, contract version, validation status, primary category suggestion, secondary tag suggestions, extracted field suggestions, missing field suggestions, confidence, confidence rationale, risk flags, suggested route target, human-review flag, suggested next step, actor/source metadata, and timestamps.
  - [x] Use queryable columns for reporting-relevant summary facts: primary category, confidence, human-review flag, suggested route target, validation status, and config version.
  - [x] Store structured suggestion details as bounded JSON only where relational rows would add unnecessary scope. If using JSON, validate with schemas before writing and materialize with schemas when reading.
  - [x] Preserve a current AI suggestion pointer or deterministic newest-result read path. Canonical `InquiryQualification.currentRouteResultId` remains for staff/policy-confirmed route results only.
  - [x] Add in-memory and Prisma repositories with defensive cloning and ordering parity, following `src/server/qualification/repository.ts` patterns.
  - [x] Persist both `aiHumanReviewRequired` and `enforcedHumanReviewRequired` or equivalently named fields if both values need to be inspected later. Reporting and routing must use the enforced value, not the AI-authored value.
- [x] Handle invalid AI output without corrupting trusted state. (AC: 2)
  - [x] Add a service function such as `validateAndSaveAiQualificationOutput` that accepts an inquiry id and candidate output from an AI adapter, validates it, and either persists a valid suggestion or records a bounded validation failure.
  - [x] On validation failure, do not call `saveManualQualification`, do not update `InquiryQualification`, do not write `InquiryRouteResult`, and do not overwrite canonical fields.
  - [x] Put the inquiry into a staff-review lifecycle state such as `Ready for Review` unless the existing status is already a stricter review state such as `Escalated` or `Closed` rules block changes.
  - [x] Record a validation failure reason using a bounded enum/string such as `schema_validation_failed`, `unknown_config_key`, `missing_required_output`, `invalid_confidence`, or `unsafe_commitment_suggestion`.
  - [x] Persist only bounded failure metadata. Do not store unbounded raw model text, raw prompts, uploaded file contents, or raw connector payloads.
  - [x] Keep the save atomic: failure record, status update, and audit event either all persist or all roll back/no-op.
- [x] Record auditable AI-contract events through the status-audit boundary. (AC: 2, 3)
  - [x] Extend `src/server/status-audit/schema.ts` with minimal event types for this story, such as `ai_qualification_validated` and `ai_qualification_rejected`, or carefully named equivalents.
  - [x] Event metadata must include inquiry id, source, actor type, actor id when available, business config version id/key/version, contract version, occurred timestamp, and created timestamp.
  - [x] Validated-output event metadata should include AI result id, primary category suggestion, secondary tag suggestions, confidence, missing field keys, risk flag keys, suggested route target key, human-review flag, and bounded rationale summary.
  - [x] Rejected-output event metadata should include validation status, failure reason, bounded issue paths/messages, and the staff-review status selected.
  - [x] Preserve existing event behavior for `message_received`, `inquiry_created`, duplicates, manual qualification, route decisions, holds, and status changes.
  - [x] Do not create a second audit repository; reuse `src/server/status-audit/repository.ts`.
- [x] Add a thin proof API without live OpenAI calls. (AC: 1, 2, 3)
  - [x] Add a nested route handler such as `POST /api/inquiries/[inquiryId]/ai-qualification` for submitting a candidate AI output object in tests or demo fixtures.
  - [x] Add `GET /api/inquiries/[inquiryId]/ai-qualification` or equivalent service access if the UI or tests need to retrieve the current AI suggestion.
  - [x] Keep route handlers thin. They should parse JSON, call the AI-enrichment service, and map validation/not-found/conflict errors to safe responses.
  - [x] Do not add a live OpenAI Responses API call, API key handling, background job, retry queue, streaming UI, or prompt builder in this story. Story 2.3 can introduce actual classification execution if needed.
  - [x] Do not add `openai` as a dependency unless implementation scope intentionally expands to a live API adapter. If it is added, justify it in the story completion notes.
- [x] Add minimal staff visibility only if needed to prove reviewability. (AC: 2, 3)
  - [x] If adding UI, keep it compact and operational: show AI suggestion versus current canonical values with clear text labels.
  - [x] AI-suggested values must be visually and textually distinct from current canonical values.
  - [x] Invalid AI output should appear as a review/risk state with the validation failure reason; trusted fields must remain unchanged.
  - [x] Do not build Epic 3's full queue/detail workbench, correction UX, activity timeline, saved views, reporting, role-based permissions, or bulk actions.
- [x] Add focused verification. (AC: 1, 2, 3)
  - [x] Add schema tests for valid contract output, missing required fields, extra keys, duplicate keys, invalid confidence, blank rationale, invalid route target, invalid risk flag, and suggested next step bounds.
  - [x] Add config-binding tests proving outputs valid for `generic-operations-demo@1.0.0` are rejected for an inquiry snapshotted to `home-services-demo@1.0.0` when keys do not match.
  - [x] Add service tests proving valid output persists as an AI suggestion and leaves `InquiryQualification` and `InquiryRouteResult` untouched.
  - [x] Add service tests proving invalid output records a validation failure, moves or keeps the inquiry in staff review, and leaves canonical qualification/route data untouched.
  - [x] Add tests proving `humanReviewRequired` is system-enforced from low confidence, risk flags, missing fields, unsafe commitment suggestions, and invalid output, even if the AI-provided flag is false.
  - [x] Add tests proving stale active/default configuration changes do not affect validation for an existing inquiry's snapshotted config version.
  - [x] Add event tests for validated and rejected AI qualification metadata.
  - [x] Add repository tests for in-memory defensive cloning, newest/current result lookup, rejection records, and Prisma materialization parity.
  - [x] Add API tests for valid output, invalid JSON, schema rejection, unknown inquiry, and root `/api/inquiries` regression behavior.
  - [x] Add conditional Prisma integration tests under `TEST_DATABASE_URL`; skip cleanly when absent.
  - [x] Add Playwright smoke coverage only if visible UI changes are added.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` if Playwright-visible UI changes are included.

### Review Findings

- [x] [Review][Patch] Enforce suggested route/category routing-rule consistency [src/server/ai-enrichment/service.ts:249]
- [x] [Review][Patch] Required fields can be treated as covered by unusable values or unexplained not-applicable entries [src/server/ai-enrichment/service.ts:301]
- [x] [Review][Patch] Duplicate risk flag keys are not rejected [src/server/ai-enrichment/schema.ts:89]
- [x] [Review][Patch] Controlled config keys are structurally unbounded [src/server/ai-enrichment/schema.ts:12]
- [x] [Review][Patch] Extracted field values are not validated against configured field types [src/server/ai-enrichment/service.ts:241]
- [x] [Review][Patch] Unsafe commitment text is only scanned for customer follow-up prompts [src/server/ai-enrichment/service.ts:319]
- [x] [Review][Patch] Rejected AI output can still populate reporting summary columns [src/server/ai-enrichment/service.ts:453]
- [x] [Review][Patch] Current-result lookup can return the wrong newest AI result on same-millisecond writes [src/server/ai-enrichment/repository.ts:109]
- [x] [Review][Patch] Staff-review status updates can race and overwrite a newly closed or escalated inquiry [src/server/ai-enrichment/repository.ts:143]
- [x] [Review][Patch] Prisma JSON result payloads are validated only after insert [src/server/ai-enrichment/repository.ts:176]
- [x] [Review][Patch] Persisted AI result records allow accepted/rejected status contradictions [src/server/ai-enrichment/schema.ts:130]
- [x] [Review][Patch] Malformed API envelopes can be stored as validation failures instead of returning 400 [src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts:29]
- [x] [Review][Patch] `invalid_confidence` is defined as a failure reason but never selected [src/server/ai-enrichment/service.ts:194]
- [x] [Review][Patch] AI audit metadata timestamps can disagree with their event timestamps [src/server/ai-enrichment/service.ts:532]
- [x] [Review][Defer] Manual qualification audit change metadata still accepts arbitrary previous/new values [src/server/status-audit/schema.ts:54] — deferred, pre-existing
- [x] [Review][Defer] Route-decision audit metadata permits contradictory routed/held states [src/server/status-audit/schema.ts:154] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Epic 1 is complete and Epic 2 is in progress in `_bmad-output/implementation-artifacts/sprint-status.yaml`.
- Story 2.1 is marked `done` and has already added the manual qualification and deterministic no-AI routing baseline in the working tree.
- The working tree is dirty because Story 2.1 implementation files are present but not committed. Treat them as required baseline context and do not revert them.
- Current git `HEAD` during story creation is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`).
- No `project-context.md` exists in this checkout; use planning artifacts, implementation artifacts, and live source files as project context.
- Installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.

### Story 2.1 Intelligence To Preserve

- `src/server/qualification` owns canonical staff/policy-confirmed qualification, structured field values, missing fields, manual/rule-based/staff-confirmed assignment modes, and deterministic no-AI route/hold results.
- `InquiryQualification` is the current canonical snapshot. `InquiryRouteResult` records canonical route/hold outcomes. AI suggestions must not be stored in either model unless staff or policy later confirms them through an explicit future flow.
- `saveManualQualification` loads the inquiry, loads the exact business config snapshot, validates values against that config, writes qualification/route/status/audit atomically, and normalizes proof UI actor metadata to `staff`/`demo-staff`.
- Story 2.1 review patches fixed route/status contradictions, stale-save enforcement, audit actor hardening, proof UI current-value prefill, secondary tag controls, bounded field values, richer audit diffs, and deterministic hold-reason validation. Do not reintroduce any of those issues.
- The manual qualification proof UI and API are intentionally minimal. Story 2.2 should not expand them into the Epic 3 workbench.

### Concrete Seed Configuration Values To Use In Tests

Use `generic-operations-demo@1.0.0` as the default AI-contract fixture unless a test explicitly proves cross-config rejection.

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

Useful fixture cases:

- A valid `project_inquiry` suggestion may include missing `site_or_location`, `current_stage`, `timeline_or_urgency`, and `preferred_follow_up_channel`.
- A valid `service_job_request` suggestion can point to `service_operations` when required fields are present and confidence is high.
- A `human_escalation` suggestion should require staff review and point toward `staff_review` when a route is suggested.
- A confidence below `humanEscalationBelowConfidence` or a risk flag such as `commitment_requested` should make `humanReviewRequired` true.

### Recommended AI Contract Shape

Use these names or very close equivalents unless implementation details require better names:

```ts
type AiQualificationContractVersion = "ai_qualification_contract_v1";

type AiQualificationFieldSuggestion = {
  fieldKey: string;
  value: string | number | boolean | null;
  valueMode: "provided" | "missing" | "not_applicable";
  confidence: number;
  sourceText: string | null;
  rationale: string | null;
};

type AiQualificationRiskFlag = {
  riskKey: string;
  holdReasonKey: string | null;
  severity: "low" | "medium" | "high";
  evidence: string;
};

type AiSuggestedRoute = {
  routeTargetKey: string | null;
  reason: string;
  confidence: number;
};

type AiSuggestedNextStep = {
  kind: "internal_note" | "customer_follow_up_prompt";
  text: string;
  requiresStaffApproval: true;
};

type AiQualificationOutput = {
  contractVersion: AiQualificationContractVersion;
  primaryCategoryKey: string;
  secondaryTagKeys: string[];
  extractedFields: AiQualificationFieldSuggestion[];
  missingFieldKeys: string[];
  confidence: number;
  confidenceRationale: string;
  riskFlags: AiQualificationRiskFlag[];
  suggestedRoute: AiSuggestedRoute;
  humanReviewRequired: boolean;
  suggestedNextStep: AiSuggestedNextStep;
};
```

Implementation notes:

- `contractVersion` is required even if only one version exists.
- `primaryCategoryKey`, `secondaryTagKeys`, `fieldKey`, `routeTargetKey`, and `holdReasonKey` must validate against the inquiry's snapshotted configuration.
- `extractedFields` should not contain duplicate `fieldKey` values.
- Missing required fields for the primary category must appear in `missingFieldKeys` unless the output explicitly marks them `not_applicable` with rationale and validation allows that status.
- `suggestedNextStep.kind === "customer_follow_up_prompt"` is still only stored as reviewable suggestion data in this story and must always require staff approval.
- Risk flags should drive `humanReviewRequired`. If any blocking hold/risk reason is present, `humanReviewRequired` must be true.
- Avoid storing raw prompts, raw model responses, raw original messages, or uploaded file contents in AI result metadata.

### Authority And Confidence Rules

- AI output never becomes canonical in this story. It can only create an AI suggestion record or a validation failure record.
- `suggestedRoute` is advisory. It must not update `InquiryRouteResult`, assignment mode, route target, owner/workflow, or deterministic route state.
- `humanReviewRequired` in the AI payload is not trusted by itself. The service must compute an enforced review outcome from:
  - validation success or failure
  - configured confidence thresholds
  - risk flags and hold reasons
  - missing required fields
  - unsafe commitment language in suggested next step
- Invalid AI output always forces staff review unless an existing stricter state such as `Escalated` should be preserved or lifecycle rules block mutation.
- Valid AI output with low confidence or blocking risk flags must still be accepted as a suggestion only if the output is schema/config valid; it then records enforced staff review.
- Confidence is meaningful only relative to the inquiry's snapshotted config:
  - `< humanEscalationBelowConfidence`: enforced review/escalation semantics.
  - `< staffReviewBelowConfidence`: enforced staff review.
  - `>= autoRouteMinConfidence`: eligible for later policy routing, but Story 2.2 does not route.
- Persist enough detail for staff and developers to understand why review was required without exposing raw prompts, raw model text, raw customer-message duplicates, or unbounded validation errors.

### Current Files To Read Before Editing

- `prisma/schema.prisma`
  - Current state: has `InquiryQualification`, `InquiryQualificationField`, and `InquiryRouteResult` from Story 2.1, plus `Inquiry`, `BusinessConfigVersion`, `AttachmentReference`, and `InquiryEvent`.
  - This story changes: add separate AI qualification result or validation failure persistence.
  - Preserve: canonical qualification/route models remain staff/policy-confirmed data, not AI suggestions.
- `src/server/qualification/schema.ts`
  - Current state: strict manual qualification schemas, config-key validation, missing-field computation, deterministic no-AI routing, status/route consistency.
  - This story changes: reuse concepts and types where helpful, but do not cram AI output schemas into the manual canonical schema file if it blurs boundaries.
  - Preserve: no unknown config keys, bounded values, no secondary tag duplicates, no status/route contradictions.
- `src/server/qualification/service.ts`
  - Current state: atomic manual qualification save and qualification/routing events.
  - This story changes: AI service must not call this path unless a future staff/policy confirmation explicitly promotes a suggestion.
  - Preserve: canonical save semantics and actor hardening.
- `src/server/qualification/repository.ts`
  - Current state: in-memory and Prisma canonical qualification/route result repositories with `saveSnapshotWithEvents`.
  - This story changes: use repository patterns for AI suggestion persistence; avoid overloading this repository unless names make the separation obvious.
- `src/server/configuration/schema.ts`
  - Current state: validates categories, fields, route targets, routing rules, hold reasons, escalation rules, confidence policy, and approved response guidance.
  - This story changes: AI-output validation should consume this config shape and reject keys outside the inquiry's snapshot.
  - Preserve: active/default semantics and cross-reference validation.
- `src/server/configuration/seed-data.ts`
  - Current state: owns real seeded config values for `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - This story changes: tests should use these values through the config service/repository.
  - Preserve: no Allied-only assumptions in generic config tests.
- `src/server/status-audit/schema.ts`
  - Current state: event types include foundational events plus Story 2.1 manual qualification, route, hold, and status events.
  - This story changes: add AI validated/rejected event metadata.
  - Preserve: strict metadata validation and no raw message/prompt/file content in events.
- `src/server/status-audit/repository.ts`
  - Current state: event repository used by inquiry and qualification services.
  - This story changes: reuse for AI-contract events; no parallel audit persistence.
- `src/app/api/inquiries/[inquiryId]/qualification/route.ts`
  - Current state: `GET`/`PUT` for manual canonical qualification, with server-owned `staff`/`demo-staff` actor metadata.
  - This story changes: do not modify unless a shared helper is truly needed. Add a separate AI qualification route.
- `src/app/inquiries/page.tsx`
  - Current state: compact inquiry log with qualification summary and manual qualification link.
  - This story changes: optionally add a compact AI suggestion/rejection summary if a visible proof is needed.
  - Preserve: bounded message preview and text labels for status/hold states.
- `src/app/inquiries/[inquiryId]/qualification/page.tsx` and `qualification-form.tsx`
  - Current state: minimal manual qualification proof UI.
  - This story changes: optional separate AI suggestion display only. Do not fold AI suggestions into editable canonical controls without explicit accept/confirm semantics.

### Recommended New Files

- `src/server/ai-enrichment/schema.ts`
- `src/server/ai-enrichment/types.ts`
- `src/server/ai-enrichment/repository.ts`
- `src/server/ai-enrichment/service.ts`
- `src/server/ai-enrichment/index.ts`
- `src/server/ai-enrichment/schema.test.ts`
- `src/server/ai-enrichment/repository.test.ts`
- `src/server/ai-enrichment/service.test.ts`
- `src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts`
- `tests/api/inquiry-ai-qualification-route.test.ts`
- `tests/integration/ai-qualification-persistence.test.ts`
- `prisma/migrations/0007_ai_qualification_contract/migration.sql`

Only add UI and e2e files if visible staff proof is implemented.

### Scope Boundaries

- Do not build Story 2.3 live classification against active configuration beyond validating a supplied candidate output against the inquiry's config snapshot.
- Do not build Story 2.4 full extraction/missing-information engine beyond validating and persisting extracted-field suggestions from the candidate output.
- Do not build Story 2.5 safe follow-up guidance generation. Store a bounded suggestion only; do not send or approve customer-facing text.
- Do not build Story 2.6 deterministic routing over AI output. Suggested route remains an AI suggestion; route policy will decide later.
- Do not build Story 2.7's full event suite beyond the minimal audit events required here.
- Do not build the Epic 3 exception workbench, correction workflow, route override UI, saved views, reporting, auth/RBAC, or role permissions.
- Do not add production OpenAI calls, prompt construction, model selection UI, API key management, background jobs, retries, queues, or streaming.
- Do not store raw prompt text, raw model responses, raw customer message duplication, file contents, OCR, or unbounded validation errors.
- Do not infer attachment contents from attachment references.

### Latest Technical Notes

- Official OpenAI Structured Outputs guidance requires JSON schemas to use a root object, `additionalProperties: false`, and required fields; optional values should be modeled with nullable unions. Use those constraints for any future Responses API schema.
- The current repository does not install the `openai` package. Latest npm metadata checked during story creation reported `openai@6.44.0`; adding it is out of scope unless live API calls are intentionally added.
- Latest npm metadata checked during story creation: Next `16.2.9`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, React `19.2.7`, Tailwind CSS `4.3.1`, Prisma `7.8.0`, TypeScript `6.0.3`.
- Keep Prisma on installed `6.19.3`; Prisma `7.8.0` is a major upgrade and not part of this story.
- Keep TypeScript on installed `5.9.3`; TypeScript `6.0.3` is a major upgrade and not part of this story.
- Use the repo's existing Zod `4.4.3` and `.superRefine` style for cross-field validation.
- Use one TypeScript Next.js App Router app with thin route handlers and domain behavior in `src/server/*`.
- Conditional PostgreSQL tests should continue to skip when `TEST_DATABASE_URL` is absent.

### Testing Requirements

- Use in-memory repositories for fast unit/service/API tests.
- Add conditional Prisma tests only under `TEST_DATABASE_URL`; delete new AI qualification rows before deleting inquiries in teardown.
- Keep test data anchored on `generic-operations-demo@1.0.0` unless a test explicitly covers `home-services-demo@1.0.0`.
- Prove in-memory and Prisma paths persist equivalent AI suggestion/failure/event data.
- Prove invalid AI output cannot mutate `InquiryQualification`, `InquiryQualificationField`, or `InquiryRouteResult`.
- Prove existing inquiry capture, duplicate prevention, manual qualification, canonical route results, foundational events, and `/api/inquiries` behavior do not regress.

### Acceptance Test Matrix

| Case | Input | Expected result |
| --- | --- | --- |
| Valid high-confidence suggestion | Config-valid category, fields, route target, no blocking risk, confidence >= `autoRouteMinConfidence` | Persist accepted AI suggestion with contract/config version; no canonical qualification or route mutation. |
| Valid low-confidence suggestion | Config-valid output with confidence below `staffReviewBelowConfidence` | Persist accepted AI suggestion; enforced human review is true; no deterministic route mutation. |
| Valid risk/commitment suggestion | Config-valid output with `commitment_requested` or equivalent risk flag | Persist accepted AI suggestion; enforced human review is true; suggested next step remains review-only. |
| Malformed schema | Missing required contract field, extra key, wrong enum, wrong nullable shape, invalid confidence | Persist bounded rejection/failure record and rejection event; preserve canonical qualification and route result. |
| Wrong controlled vocabulary | Category, secondary tag, field, hold reason, or route target absent from inquiry snapshot | Reject candidate; record human-actionable failure reason; preserve canonical state. |
| Snapshot drift | Active/default config changes after inquiry creation | Validation still uses inquiry's snapshotted `BusinessConfigVersion`; active config drift does not affect result. |
| AI says no review but policy requires review | `humanReviewRequired: false` with low confidence, missing required fields, or blocking risk | Persist AI-authored flag if useful, but enforced review is true and downstream code uses enforced value. |
| Invalid output over existing canonical data | Inquiry already has `InquiryQualification` and `InquiryRouteResult` | Rejection path leaves canonical qualification, fields, and route result unchanged. |

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Schema/API/service tests prove all required AI output fields are present, strict, bounded, config-valid, and unknown/invalid output is rejected. |
| AC2 | Service/repository/integration tests prove rejected AI output leaves canonical qualification/route data untouched, records a bounded validation failure, sets or preserves staff-review status, and emits rejection audit metadata atomically. |
| AC3 | Repository/service/API tests prove valid AI output is persisted as a reviewable AI suggestion with config version and contract version, remains separate from `InquiryQualification` and `InquiryRouteResult`, and emits validated-output audit metadata. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.2-Define-the-AI-Qualification-Contract]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Canonical-Inquiry-State-Model]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Classification]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Information-Extraction-and-Missing-Detail-Detection]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-and-Human-Confirmation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.3-AI-Enrichment-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#8-AI-Decision-Flow]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#State-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/2-1-establish-manual-qualification-and-routing-baseline.md#Dev-Notes]
- [Source: prisma/schema.prisma]
- [Source: src/server/qualification/schema.ts]
- [Source: src/server/qualification/service.ts]
- [Source: src/server/status-audit/schema.ts]
- [Source: src/server/configuration/seed-data.ts]
- [Source: https://developers.openai.com/api/docs/guides/structured-outputs]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- `npm test -- src/server/ai-enrichment/schema.test.ts` - red first on missing `./schema`, then passed after schema implementation.
- `npm test -- src/server/ai-enrichment/service.test.ts` - red first on missing `validateAndSaveAiQualificationOutput`, then passed after service orchestration and audit events.
- `npm test -- src/server/ai-enrichment/repository.test.ts` - red first on missing repository, then passed after in-memory repository implementation.
- `npm test -- tests/api/inquiry-ai-qualification-route.test.ts` - red first on missing route, then passed after proof API implementation.
- `npm test -- tests/integration/ai-qualification-persistence.test.ts` - skipped cleanly because `TEST_DATABASE_URL` is not set.
- `npm test -- src/server/ai-enrichment/schema.test.ts src/server/ai-enrichment/service.test.ts src/server/ai-enrichment/repository.test.ts tests/api/inquiry-ai-qualification-route.test.ts` - passed after review regression coverage (`24 passed`).
- Final verification run: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Party Mode hardening applied: controlled-vocabulary authority boundaries, enforced human-review semantics, confidence threshold rules, nullable schema guidance, and acceptance test matrix added.
- Implemented `src/server/ai-enrichment` as a separate AI suggestion boundary with strict Zod contract schemas, exported TypeScript types, authority metadata, config-bound validation, service orchestration, and in-memory/Prisma repositories.
- Added `InquiryAiQualificationResult` and migration `0007_ai_qualification_contract` so accepted suggestions and rejected validation records persist separately from `InquiryQualification` and `InquiryRouteResult`.
- Added `validateAndSaveAiQualificationOutput` to load the inquiry's exact config snapshot, validate candidate output, compute enforced review semantics, persist accepted/rejected AI records, update staff-review status when required, and write audit events atomically.
- Extended status audit validation with `ai_qualification_validated` and `ai_qualification_rejected` metadata while preserving existing foundational, duplicate, manual qualification, route, hold, and status events.
- Added thin `GET`/`POST /api/inquiries/[inquiryId]/ai-qualification` proof route without OpenAI dependency, live model calls, prompts, background jobs, or UI expansion.
- Applied code-review hardening for config-bound route suggestions, required-field value semantics, duplicate risk keys, bounded keys, field-type checks, unsafe next-step scanning, rejected-result summary hygiene, deterministic current-result reads, guarded staff-review status updates, pre-write JSON validation, result-state invariants, malformed API envelopes, invalid confidence failure reasons, and audit timestamp consistency.
- No visible UI was added; reviewability is proven through persisted current-result retrieval, API tests, repository tests, service tests, and audit metadata. `npm run test:e2e` was not run because there were no Playwright-visible UI changes.
- Final verification passed: Prisma client generation, lint, typecheck, full Vitest suite (`125 passed`, `9 skipped`), and Next production build.

### File List

- _bmad-output/implementation-artifacts/2-2-define-the-ai-qualification-contract.md
- _bmad-output/implementation-artifacts/deferred-work.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- prisma/schema.prisma
- prisma/migrations/0007_ai_qualification_contract/migration.sql
- src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts
- src/server/ai-enrichment/index.ts
- src/server/ai-enrichment/repository.test.ts
- src/server/ai-enrichment/repository.ts
- src/server/ai-enrichment/schema.test.ts
- src/server/ai-enrichment/schema.ts
- src/server/ai-enrichment/service.test.ts
- src/server/ai-enrichment/service.ts
- src/server/ai-enrichment/types.ts
- src/server/status-audit/schema.test.ts
- src/server/status-audit/schema.ts
- src/server/status-audit/types.ts
- tests/api/inquiry-ai-qualification-route.test.ts
- tests/integration/ai-qualification-persistence.test.ts

## Change Log

- 2026-06-19: Created ready-for-dev story context for Story 2.2.
- 2026-06-19: Applied Party Mode hardening for authority boundaries, review enforcement, confidence semantics, and acceptance-test coverage.
- 2026-06-19: Implemented AI qualification contract, snapshot-bound validation, separate AI result persistence, rejection handling, audit events, proof API, and focused verification coverage.
- 2026-06-19: Applied code-review hardening patches and moved Story 2.2 to done after verification.

## Open Questions

- None blocking. Treat Story 2.2 as a strict contract, validation, persistence, and audit slice for supplied AI output. Live model calls and deterministic policy over AI output belong to later Epic 2 stories.
