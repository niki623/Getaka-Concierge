---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.3: Classify Inquiries Using Active Business Configuration

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a staff user,
I want inquiries to receive an advisory classification candidate from the inquiry's captured business configuration,
so that review and later routing can start from the right configured vocabulary without changing canonical qualification or route state.

## Acceptance Criteria

1. Given an inquiry references a captured business configuration version, when classification runs, then the system creates an advisory classification candidate from that exact configuration version, selects exactly one primary category key from that version, and stores validation status, confidence, and rationale with the candidate.
2. Given the active/default configuration has changed after inquiry capture, when classification runs, then the system still uses the inquiry's captured `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion`, and rejects classifier vocabulary that does not belong to that snapshot.
3. Given an inquiry appears to span multiple categories, when classification runs, then the system may store secondary tags from the same configuration version, and invalid, duplicate, or primary-repeating secondary tags reject the candidate.
4. Given the inquiry does not fit any configured category with sufficient confidence according to the snapshotted config confidence policy, when classification completes, then the system enforces staff review or human escalation, stores that review requirement on the advisory candidate, and does not treat any route as confirmed.
5. Given classification produces an accepted or rejected candidate, when persistence completes, then canonical `InquiryQualification`, `InquiryQualificationField`, and `InquiryRouteResult` remain unchanged, and only `InquiryAiQualificationResult`, existing AI qualification events, and the existing guarded staff-review status behavior may be affected.
6. Given classification runs more than once for the same inquiry, when each run completes, then each run creates a new historical AI qualification result, the current-result read path returns the newest result, and previous candidate results remain auditable.

## Tasks / Subtasks

- [x] Add a config-bound advisory classification execution boundary. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add a service entry point such as `classifyInquiryUsingConfig` under `src/server/ai-enrichment`, or a focused `src/server/ai-enrichment/classification.ts` module exported through `src/server/ai-enrichment/index.ts`.
  - [x] Load the inquiry by id through `InquiryRepository.findById`, then load the inquiry's exact `BusinessConfigVersion` using `businessConfigKey`, `businessConfigVersion`, and `businessConfigVersionId`.
  - [x] If those three snapshot identifiers do not resolve to one exact config version, reject the classification run with a conflict and do not persist a misleading accepted candidate.
  - [x] Never classify against the currently active/default configuration when an inquiry already has a snapshotted config version.
  - [x] Build the allowed classification vocabulary from the loaded config snapshot: category keys, labels, descriptions, route targets, routing rules, hold reasons, escalation rules, and confidence policy.
  - [x] Return or persist exactly one `primaryCategoryKey` from that config version.
  - [x] Allow `secondaryTagKeys` only from the same config version, with no duplicates and no repeat of the primary category.
  - [x] Store `confidence` and `confidenceRationale` through the existing AI qualification result record.
  - [x] Confidence thresholds must come from the snapshotted config's `confidencePolicy`; do not hardcode fallback thresholds or let the adapter own policy decisions.
  - [x] Treat confidence below `staffReviewBelowConfidence` as staff review required and confidence below `humanEscalationBelowConfidence` as human escalation semantics.
  - [x] If no category is above the configured threshold, classify as `human_escalation` when that category exists; otherwise reject the candidate as a configuration problem and force staff review.
- [x] Introduce a classifier adapter seam and deterministic config-bound implementation without production OpenAI access. (AC: 1, 2, 3)
  - [x] Define a small adapter interface such as `InquiryClassificationAdapter` that receives the inquiry, the snapshotted business configuration, and bounded message text.
  - [x] Define an explicit candidate shape before mapping to `AiQualificationOutput`:
    - `primaryCategoryKey: string`
    - `secondaryTagKeys: string[]`
    - `confidence: number`
    - `rationale: string`
    - `reviewRequired: boolean`
    - `suggestedRoute?: { routeTargetKey: string | null; rationale: string }`
    - optional bounded `riskSignals` or `reviewReasonKeys` that must map to configured hold/escalation keys.
  - [x] Implement a deterministic/demo-oriented adapter such as `ConfigKeywordClassificationAdapter` for this story. It must be config-bound and must not hardcode generic-only category values as product truth.
  - [x] The adapter may propose category, secondary tags, confidence, rationale, and review signals; the service/mapping layer must validate vocabulary and confidence policy instead of trusting the adapter to self-police.
  - [x] Tests may use a fake adapter to return deterministic candidates for `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - [x] Do not require `OPENAI_API_KEY`, network access, background jobs, streaming, retries, or queues for this story.
  - [x] Do not add a live OpenAI adapter in this story. Leave the adapter seam ready for a later live implementation.
- [x] Convert classifier output into the existing Story 2.2 AI qualification contract. (AC: 1, 2, 3, 4, 5)
  - [x] Reuse `AI_QUALIFICATION_CONTRACT_VERSION` and `validateAndSaveAiQualificationOutput`; do not create a second AI suggestion persistence path.
  - [x] Build a full `AiQualificationOutput` candidate from classification output before saving.
  - [x] For this classification-only story, do not pretend field extraction happened. Use `extractedFields: []` and set `missingFieldKeys` to the configured required fields for the selected primary category, unless the adapter provides explicitly validated field evidence that belongs to Story 2.4 scope.
  - [x] Treat the resulting enforced staff-review state as expected when `missingFieldKeys` contains configured required fields. Story 2.4 will replace the conservative all-missing placeholder with actual extraction and missing-field detection.
  - [x] Set `suggestedRoute.routeTargetKey` from the config routing rule for the selected primary category when one exists; keep it advisory only.
  - [x] Store advisory route data now so later staff review and deterministic routing work can compare what the classifier suggested against canonical routing decisions. Do not use the route suggestion as assignment evidence.
  - [x] Set `suggestedNextStep` to a bounded internal note such as staff review or next classification action. Do not generate customer-facing follow-up guidance in this story.
  - [x] Use `riskFlags` for low-confidence, commitment-related, urgent/sensitive, technical/commercial, unsupported, or no-fit cases only when the risk or hold reason key exists in the same config snapshot.
  - [x] Treat the AI/classifier-provided `humanReviewRequired` as advisory; continue using existing enforced review semantics from validation, confidence thresholds, risk flags, and missing fields.
- [x] Persist the classification result as reviewable AI suggestion data. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Save accepted and rejected classification candidates through `InquiryAiQualificationResult`.
  - [x] Preserve queryable summary columns: `primaryCategoryKey`, `secondaryTagKeys`, `confidence`, `confidenceRationale`, `suggestedRouteTargetKey`, `enforcedHumanReviewRequired`, `validationStatus`, and config version fields.
  - [x] Keep canonical `InquiryQualification`, `InquiryQualificationField`, and `InquiryRouteResult` untouched. Do not call `saveManualQualification` from classification execution.
  - [x] Do not update owner/workflow, assignment mode, route decision, or canonical route result in this story.
  - [x] If staff review is enforced, allow the existing AI validation path to move non-closed/non-escalated inquiries to `Ready for Review`; preserve `Escalated` and `Closed` behavior.
  - [x] Candidate persistence, validation/rejection events, and any guarded staff-review status update must be atomic through the existing save-with-events path. Do not return success after a partial write.
  - [x] Every classification run creates a new historical `InquiryAiQualificationResult`; do not replace or delete previous candidates. Current-result lookup must return the newest result.
  - [x] No Prisma migration is expected unless the implementation proves existing `InquiryAiQualificationResult` cannot store required classification data. Prefer using the current model.
- [x] Add a thin proof API for running classification. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add `POST /api/inquiries/[inquiryId]/classification`.
  - [x] Keep route handlers thin: parse the request, call the classification service, and map validation, not-found, and conflict errors to safe JSON responses.
  - [x] Response body should expose the saved candidate result id, validation status, enforced review flag, primary category, secondary tags, confidence, rationale, suggested route target, config version, and current inquiry status.
  - [x] Failure cases must include unknown inquiry, missing/unresolvable config snapshot, invalid classifier output, wrong-config vocabulary, malformed request, and low-confidence/no-fit review semantics.
  - [x] Preserve existing `GET`/`POST /api/inquiries/[inquiryId]/ai-qualification` behavior for supplied candidate-output tests and demos.
  - [x] Quote bracketed route paths in shell commands, for example `'src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts'`.
  - [x] Do not add UI unless a minimal proof surface is needed. If UI is added, show classification as suggested data, not current truth.
- [x] Record audit metadata without expanding into Story 2.7. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Reuse existing `ai_qualification_validated`, `ai_qualification_rejected`, and `status_changed` events emitted by `validateAndSaveAiQualificationOutput`.
  - [x] Ensure event metadata includes inquiry id, actor, source, config version id/key/version, contract version, selected primary category, secondary tags, confidence, enforced review flag, and bounded rationale summary for accepted candidates.
  - [x] Rejected candidates must store bounded validation issues and a human-actionable failure reason.
  - [x] Do not create a parallel audit repository or a full Story 2.7 event suite.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add unit tests for the classifier adapter contract and classification-to-contract mapping. Split into `classification.test.ts` and `classification-mapping.test.ts` if that keeps adapter behavior separate from contract conversion.
  - [x] Add service tests proving classification loads the inquiry's snapshotted config version and ignores active/default config drift.
  - [x] Add service tests proving accepted classification persists an AI result with one primary category, optional secondary tags, confidence, rationale, contract version, config version, and no canonical qualification/route mutation.
  - [x] Add tests proving low-confidence or no-fit classification enforces staff review or `human_escalation`, including confidence exactly at threshold, just below threshold, and no-match cases.
  - [x] Add tests proving secondary tags cannot duplicate the primary category or reference another config version.
  - [x] Add tests proving wrong-config categories, route targets, hold reasons, and risk keys are rejected as bounded validation failures.
  - [x] Add tests proving each rerun creates a new candidate result, preserves older candidates, and returns the newest result as current.
  - [x] Add API tests for the classification route: happy path, unknown inquiry, unresolvable config snapshot, config drift, wrong vocabulary, low confidence, malformed request, rerun behavior, and root `/api/inquiries` regression behavior.
  - [x] Add conditional Prisma integration tests under `TEST_DATABASE_URL` only if classification adds new durable behavior not already covered by the AI qualification persistence tests. Skip cleanly when absent.
  - [x] Add Playwright coverage only if visible UI changes are added.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` only if Playwright-visible UI changes are included.

### Review Findings

- [x] [Review][Patch] Low-confidence escalation masks invalid classifier route vocabulary [src/server/ai-enrichment/classification.ts:331]
- [x] [Review][Patch] Secondary tags beyond the contract max are silently dropped before validation [src/server/ai-enrichment/classification.ts:208]
- [x] [Review][Patch] No-fit configs without `human_escalation` can persist a fallback accepted category [src/server/ai-enrichment/classification.ts:257]
- [x] [Review][Patch] Malformed or throwing adapter output can bypass rejected-result persistence [src/server/ai-enrichment/classification.ts:137]
- [x] [Review][Patch] Adapter route suggestions can bypass configured route-rule intent [src/server/ai-enrichment/classification.ts:352]
- [x] [Review][Patch] Low-confidence risk keys are emitted even when absent from the snapshot config [src/server/ai-enrichment/classification.ts:370]
- [x] [Review][Patch] Review signals use hard-coded tokens instead of configured escalation triggers [src/server/ai-enrichment/classification.ts:454]

## Dev Notes

### Current Repository State

- Epic 1 is complete and Epic 2 is in progress in `_bmad-output/implementation-artifacts/sprint-status.yaml`.
- Story 2.1 is `done` and established canonical manual qualification, deterministic no-AI routing, route/hold status semantics, and manual proof UI/API.
- Story 2.2 is `done` and established the strict AI qualification contract, config-bound validation, separate AI result persistence, rejection handling, audit events, and a proof API for supplied candidate output.
- The working tree is dirty because Story 2.1 and Story 2.2 implementation files are present but not committed. Treat them as required baseline context and do not revert them.
- Current git `HEAD` during story creation is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`).
- No `project-context.md` exists in this checkout; use planning artifacts, implementation artifacts, and live source files as project context.
- Installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.

### Previous Story Intelligence To Preserve

- `src/server/qualification` owns canonical staff/policy-confirmed qualification, structured field values, missing fields, manual/rule-based/staff-confirmed assignment modes, and deterministic no-AI route/hold results.
- `InquiryQualification` is the current canonical snapshot. `InquiryRouteResult` records canonical route/hold outcomes. Classification suggestions must not be written into either model unless a future staff/policy confirmation flow explicitly promotes them.
- `src/server/ai-enrichment` owns AI suggestion validation and persistence. Story 2.3 should extend this boundary instead of creating another suggestion store.
- `validateAndSaveAiQualificationOutput` already loads the inquiry, loads the inquiry's exact config snapshot, validates controlled vocabulary and confidence semantics, persists accepted/rejected AI results, updates staff-review status when required, and emits audit events atomically.
- Story 2.2 review hardening fixed route/category mismatch validation, required-field semantics, duplicate risk keys, bounded config keys, field-type checks, unsafe next-step scanning, rejected-result summary hygiene, deterministic current-result reads, guarded staff-review status updates, pre-write JSON validation, result-state invariants, malformed API envelopes, invalid confidence failure reasons, and audit timestamp consistency. Do not reintroduce these issues.
- The existing proof API at `/api/inquiries/[inquiryId]/ai-qualification` is for supplied candidate outputs. Classification execution should be a separate thin route or clearly separated service path.

### Story 2.3 Implementation Shape

The desired shape is:

1. `classifyInquiryUsingConfig(inquiryId, options)` loads the inquiry and exact config snapshot.
2. The service passes bounded inquiry text and config vocabulary to a classifier adapter.
3. The adapter returns a classification candidate: primary category, optional secondary categories, confidence, rationale, and optional risk/review signals.
4. The service converts that candidate into the existing `AiQualificationOutput` contract.
5. The existing `validateAndSaveAiQualificationOutput` path validates and persists it.
6. Accepted results become reviewable AI suggestion records; rejected results become bounded validation-failure records.
7. Canonical qualification and deterministic route state remain untouched.

`classifyInquiryUsingConfig` should return the saved `InquiryAiQualificationResult`, validation status, enforced review flag, current inquiry status, and the config version used for the run. It should not expose adapter output as trusted unless it has passed the Story 2.2 validation path.

### Classification Candidate Contract

Define a small classification candidate contract before mapping into `AiQualificationOutput`. Use this shape or a close equivalent:

```ts
type InquiryClassificationCandidate = {
  primaryCategoryKey: string;
  secondaryTagKeys: string[];
  confidence: number;
  rationale: string;
  reviewRequired: boolean;
  suggestedRoute?: {
    routeTargetKey: string | null;
    rationale: string;
  };
  reviewReasonKeys?: string[];
};
```

Contract rules:

- `primaryCategoryKey`, every `secondaryTagKeys` entry, and `suggestedRoute.routeTargetKey` must validate against the inquiry's snapshotted config version.
- `confidence` is interpreted only through the snapshotted config's `confidencePolicy`.
- `reviewRequired` from the adapter is advisory. Existing enforced review semantics still decide persisted `enforcedHumanReviewRequired`.
- Invalid candidate vocabulary maps into the existing rejected AI qualification result path with bounded validation issues.
- The adapter may not decide canonical category, route, owner, workflow, assignment mode, or status.

### Classification Persistence Contract

Classification output is persisted only through `InquiryAiQualificationResult` via the existing Story 2.2 validation path. It may produce an advisory `suggestedRoute`, primary category, secondary tags, confidence, rationale, review flag, and internal next step. It must not mutate canonical manual qualification, canonical route result, assignment, owner, or workflow state. Human review is represented through candidate validation/rejection, `enforcedHumanReviewRequired`, existing AI qualification events, and the existing guarded staff-review status behavior until later stories introduce confirmed routing behavior.

Non-mutation guarantee:

- No classification outcome may write `InquiryQualification`.
- No classification outcome may write `InquiryQualificationField`.
- No classification outcome may write `InquiryRouteResult`.
- No classification outcome may update owner/workflow, assignment mode, route decision, confirmed route target, or staff-confirmed category.
- Existing canonical manual qualification and route records must remain byte-for-byte equivalent in tests except for unrelated timestamps if the repository materializer normalizes them.

Rerun behavior:

- Every classification run creates a new `InquiryAiQualificationResult`.
- Previous accepted or rejected candidates remain auditable.
- Current-result lookup returns the newest result using the existing deterministic newest-result read path.
- Re-running classification must not delete, replace, or silently mutate an earlier candidate.

Classification-only output should be conservative about fields. Until Story 2.4 implements extraction and missing-information detection, this story should either:

- leave `extractedFields` empty and list the selected category's configured required fields in `missingFieldKeys`, or
- include only field suggestions that the implementation can validate without drifting into Story 2.4.

The first option is safer and keeps the boundary clean. It will usually enforce staff review because the inquiry remains incomplete until Story 2.4 extracts known fields and evaluates missing information precisely.

### Confidence And No-Fit Semantics

- `autoRouteMinConfidence`, `staffReviewBelowConfidence`, and `humanEscalationBelowConfidence` come from the inquiry's snapshotted `BusinessConfigVersion.payload.confidencePolicy`.
- The current config schema requires a confidence policy, so missing confidence policy is a configuration conflict, not a reason to invent fallback thresholds.
- Confidence greater than or equal to `autoRouteMinConfidence` can be stored as a high-confidence advisory classification, but Story 2.3 still does not auto-route.
- Confidence below `staffReviewBelowConfidence` enforces staff review.
- Confidence below `humanEscalationBelowConfidence` enforces human escalation semantics. Prefer a config-valid `human_escalation` primary category when present.
- If no configured category can be selected, and the config has no valid human-escalation category, persist a bounded rejected AI qualification result and force staff review. Do not store `primaryCategoryKey: null` on accepted records because accepted Story 2.2 results require a primary category.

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

Useful classification fixtures:

- "Need a service visit next week" can classify as `service_job_request` with `service_operations` as an advisory route target.
- "Can someone give me a quote for a bigger job next week?" can classify as `project_inquiry` or `sales_product_inquiry` with `commitment_requested` review semantics, depending on adapter scoring.
- "I need help" with no category fit should classify as `human_escalation` or enforce staff review with low confidence.
- A `home-services-demo@1.0.0` inquiry must reject generic categories such as `service_job_request` and accept only home-service categories such as `repair_request` when that config is snapshotted.
- Add at least one test-only second version of the same config key, or an equivalent fixture, where categories overlap semantically but route targets or required fields differ. This proves the implementation is using the inquiry snapshot rather than the active/default version by accident.

### Current Files To Read Before Editing

- `src/server/ai-enrichment/service.ts`
  - Current state: validates and persists supplied AI contract output against the inquiry's snapshotted config.
  - This story changes: add a classification execution path that calls the existing validation/persistence function.
  - Preserve: invalid output cannot mutate canonical qualification or route data; status changes remain guarded and atomic.
- `src/server/ai-enrichment/schema.ts`
  - Current state: strict v1 AI qualification contract, result record invariants, failure reasons, candidate sources, and authority metadata.
  - This story changes: add classification candidate schemas only if useful; do not loosen `aiQualificationOutputSchema`.
  - Preserve: root strict object, all top-level contract fields, bounded strings/arrays, no duplicate keys, no primary-category duplicate in secondary tags.
- `src/server/ai-enrichment/types.ts`
  - Current state: persistence input and repository interfaces.
  - This story changes: add adapter and classification result types if not colocated in a new module.
  - Preserve: existing repository contract and atomic save-with-events behavior.
- `src/server/ai-enrichment/repository.ts`
  - Current state: in-memory and Prisma repositories for current/result history, accepted/rejected invariants, and event/status atomicity.
  - This story changes: probably none.
  - Preserve: current result ordering by newest sequence/time, defensive cloning, pre-write JSON validation, and rejected-result summary hygiene.
- `src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts`
  - Current state: `GET` current AI suggestion and `POST` supplied candidate output for proof tests.
  - This story changes: do not modify unless extracting shared response helpers is worth it.
  - Preserve: malformed envelopes return 400 and do not persist results.
- `src/app/api/inquiries/[inquiryId]/qualification/route.ts`
  - Current state: canonical manual qualification API.
  - This story changes: should not be touched.
  - Preserve: AI/classification suggestions do not flow through manual canonical qualification.
- `src/server/configuration/schema.ts`
  - Current state: validates categories, fields, route targets, routing rules, hold reasons, escalation rules, confidence policy, and approved guidance.
  - This story changes: classification should consume this config shape and never bypass it.
  - Preserve: active/default semantics and cross-reference validation.
- `src/server/configuration/seed-data.ts`
  - Current state: owns real seeded values for `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - This story changes: tests should use these configs through the configuration repository/service.
  - Preserve: no Allied-only assumptions in classifier logic.
- `src/server/inquiries/schema.ts`
  - Current state: inquiry record, status, capture, duplicate, and config snapshot schemas.
  - This story changes: likely none.
  - Preserve: source/channel validation, bounded original message, and inquiry status enum.
- `src/server/status-audit/schema.ts`
  - Current state: event validation includes `ai_qualification_validated`, `ai_qualification_rejected`, and `status_changed`.
  - This story changes: likely none unless classification metadata genuinely needs a bounded optional source marker.
  - Preserve: strict metadata validation and no raw prompt/model/customer-message duplication in events.
- `tests/api/inquiry-ai-qualification-route.test.ts`
  - Current state: covers supplied candidate output proof route.
  - This story changes: add a sibling classification route test file or extend only if the route is shared.
  - Preserve: root `/api/inquiries` mutation regression.

### Recommended New Files

- `src/server/ai-enrichment/classification.ts`
- `src/server/ai-enrichment/classification.test.ts`
- `src/app/api/inquiries/[inquiryId]/classification/route.ts`
- `tests/api/inquiry-classification-route.test.ts`

Only add integration or e2e files if the implementation adds new durable behavior or visible UI beyond the current AI suggestion persistence path.

### Scope Boundaries

- Do not build full field extraction or exact missing-information detection; that belongs to Story 2.4.
- Do not generate safe customer follow-up guidance; that belongs to Story 2.5.
- Do not apply deterministic routing policy over AI output; that belongs to Story 2.6.
- Do not record the full qualification/routing event suite beyond existing AI validation/rejection events; that belongs to Story 2.7.
- Do not build Epic 3 queue/detail correction UX, route override UI, saved views, reporting, role permissions, bulk actions, or staff assignment flows.
- Do not overwrite `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, owner/workflow, or confirmed route state.
- Do not store raw prompt text, raw model responses, unbounded adapter traces, file contents, OCR output, or raw connector payloads.
- Do not infer attachment contents from attachment references.
- Do not add dependency or framework upgrades. Keep Prisma on `6.19.3` and TypeScript on `5.9.3` for this story.

### Latest Technical Notes

- Current installed versions: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.
- Latest npm metadata checked on 2026-06-19: Next `16.2.9`, React `19.2.7`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, OpenAI SDK `6.44.0`, Prisma `7.8.0`, TypeScript `6.0.3`, and ESLint `10.5.0`.
- Prisma `7.8.0` and TypeScript `6.0.3` are major-version upgrades relative to the repo; do not upgrade them in this story.
- Official OpenAI Structured Outputs guidance continues to require strict JSON schema behavior for schema adherence: root object schemas, required fields, `additionalProperties: false`, and nullable fields for optional semantics. Story 2.2 already encoded those constraints; Story 2.3 must not bypass them. Source: https://developers.openai.com/api/docs/guides/structured-outputs
- The repo does not currently install `openai`. Adding it is out of scope unless the dev agent intentionally implements an optional live adapter and keeps all tests no-key/no-network.

### Testing Requirements

- Use in-memory repositories for fast unit, service, and API tests.
- Seed real configuration values through `seedBusinessConfigurations`; do not build fake configs that skip schema validation.
- Prove classifier output is bound to the inquiry's snapshotted config version, including after active/default config drift.
- Prove accepted classification persists an AI suggestion record with contract/config version and leaves canonical qualification and route data untouched.
- Prove rejected or low-confidence classification records bounded failure/review metadata and does not confirm a route.
- Prove route target suggestions match the selected category's config routing rule when present.
- Prove missing extraction boundary: classification-only results do not invent field values and do not imply file contents were processed.
- Prove confidence boundary behavior at `autoRouteMinConfidence`, below `staffReviewBelowConfidence`, below `humanEscalationBelowConfidence`, and no-match/no-fit.
- Prove rerun behavior: new historical result each run, previous results retained, newest result is current.
- Keep conditional Prisma tests behind `TEST_DATABASE_URL`; delete AI qualification rows before deleting inquiries in teardown.
- Run `npm run test:e2e` only if a visible proof UI is added or changed.

### Required Test Evidence

Before moving the story to review, the implementation must show evidence for:

- Happy path: one primary category, confidence, rationale, conservative missing required fields, advisory route, accepted candidate.
- Multi-category: primary preserved, secondary tags valid and deduplicated.
- No-fit/low-confidence: human review required or human escalation selected, route not confirmed.
- Confidence boundaries: exactly at threshold, just below threshold, and no match.
- Snapshot drift: active/default config changes after inquiry capture, old snapshot still used.
- Wrong config output: rejected and persisted through the existing AI rejection path.
- Canonical untouched: manual qualification and route records unchanged after accepted and rejected classification.
- API proof route: success, inquiry not found, unresolvable config snapshot, invalid adapter output, wrong vocabulary, low-confidence review case, and rerun behavior.
- Contract mapping: classification output becomes valid `AiQualificationOutput` using the existing contract version.
- Current result: repeated classification writes history and returns the newest result as current.

### Acceptance Test Matrix

| Case | Input | Expected result |
| --- | --- | --- |
| Generic service classification | Generic-config inquiry text asks for a service visit | Accepted AI result with `primaryCategoryKey: service_job_request`, confidence/rationale, advisory `service_operations` route target, conservative missing-field placeholder, and no canonical qualification/route mutation. |
| Multi-category inquiry | Message spans service and project language | One primary category plus valid secondary tags; secondary tags do not duplicate primary; result remains a suggestion. |
| Confidence boundary | Message score is exactly at, just below, and below configured confidence thresholds | Boundary behavior follows the snapshotted config policy; staff review or escalation is enforced only according to that policy; no route confirmed. |
| Low-confidence no-fit | Message is too vague or no category fits | Enforced staff review is true; result classifies as `human_escalation` when available or records a bounded rejection; no route confirmed. |
| Commitment request | Message asks for a quote, install date, technical advice, procurement, or resolution promise | Classification may select the best category, but risk/review semantics require staff review; suggested next step remains internal/review-only. |
| Config snapshot drift | Inquiry created under generic config, default later changes to home services | Classification still validates only against `generic-operations-demo@1.0.0`. |
| Wrong config category | Adapter returns `repair_request` for a generic-config inquiry | Candidate is rejected with bounded validation issues; canonical state remains unchanged. |
| Home services config | Inquiry snapshotted to `home-services-demo@1.0.0` | Classification uses home-service category keys and rejects generic category keys. |
| Existing canonical qualification | Inquiry already has manual qualification and route result | Classification result persists separately and leaves `InquiryQualification` and `InquiryRouteResult` unchanged. |
| Rerun classification | Classification runs twice for one inquiry | Two historical AI qualification results exist; the newest result is returned as current; neither run mutates canonical qualification or route data. |

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Service/API tests prove classification loads the inquiry config snapshot, selects exactly one primary category from that version, stores validation status, confidence/rationale, and persists through `InquiryAiQualificationResult`. |
| AC2 | Service/API tests prove active/default config drift does not change classification vocabulary and wrong-snapshot vocabulary is rejected. |
| AC3 | Schema/service tests prove valid secondary tags persist while duplicate tags, unknown tags, and tags repeating the primary category are rejected. |
| AC4 | Service/API tests prove low-confidence, no-fit, risky, commitment-related, or unsupported-category cases enforce staff review/human escalation and never write confirmed route state. |
| AC5 | Service/repository/API tests prove accepted and rejected classification candidates leave `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, owner/workflow, assignment mode, and confirmed route untouched. |
| AC6 | Repository/service/API tests prove each classification run creates a new historical AI result and current-result lookup returns the newest result. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.3-Classify-Inquiries-Using-Active-Business-Configuration]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Classification]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-and-Human-Confirmation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.3-AI-Enrichment-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#8-AI-Decision-Flow]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Voice-and-Tone]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#State-Patterns]
- [Source: _bmad-output/implementation-artifacts/2-1-establish-manual-qualification-and-routing-baseline.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-2-define-the-ai-qualification-contract.md#Dev-Notes]
- [Source: prisma/schema.prisma]
- [Source: src/server/ai-enrichment/schema.ts]
- [Source: src/server/ai-enrichment/service.ts]
- [Source: src/server/ai-enrichment/repository.ts]
- [Source: src/server/configuration/seed-data.ts]
- [Source: src/server/status-audit/schema.ts]
- [Source: https://developers.openai.com/api/docs/guides/structured-outputs]

## Dev Agent Record

### Agent Model Used

Codex (GPT-5)

### Debug Log References

- Red phase: `npm test -- src/server/ai-enrichment/classification.test.ts src/server/ai-enrichment/classification-mapping.test.ts tests/api/inquiry-classification-route.test.ts` failed on missing classification module/route as expected.
- Focused verification: `npm test -- src/server/ai-enrichment/classification.test.ts src/server/ai-enrichment/classification-mapping.test.ts tests/api/inquiry-classification-route.test.ts` passed, 19 tests.
- Review patch verification: `npm test -- src/server/ai-enrichment/classification-mapping.test.ts src/server/ai-enrichment/classification.test.ts src/server/ai-enrichment/service.test.ts` passed, 33 tests.
- Final verification: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` passed. `npm run test:e2e` was not run because this story added no visible UI changes.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Party Mode hardening applied: advisory classification wording, candidate contract, snapshot confidence policy, persistence contract, non-mutation guarantee, rerun behavior, API response contract, and required test evidence.
- Implemented `classifyInquiryUsingConfig` as a config-snapshot-bound classification execution boundary that loads the inquiry's captured config version, rejects unresolved snapshots, maps adapter output into the existing AI qualification contract, and persists only through `validateAndSaveAiQualificationOutput`.
- Added `InquiryClassificationAdapter`, `ConfigKeywordClassificationAdapter`, conservative classification-to-contract mapping, confidence-policy handling, human-escalation semantics, advisory route mapping, bounded risk/review metadata, and test dependency hooks.
- Added `POST /api/inquiries/[inquiryId]/classification` as a thin proof route with safe JSON errors and compact saved-candidate response fields.
- Verified accepted and rejected classification candidates remain advisory AI result records, preserve canonical qualification/route state, support reruns as history, and use existing AI validation/rejection/status audit events.
- Applied code review hardening for invalid adapter routes, secondary tag max validation, missing human-escalation configs, adapter failure persistence, route-rule enforcement, configured low-confidence risk keys, and configured escalation triggers.

### File List

- _bmad-output/implementation-artifacts/2-3-classify-inquiries-using-active-business-configuration.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- src/app/api/inquiries/[inquiryId]/classification/route.ts
- src/server/ai-enrichment/classification.ts
- src/server/ai-enrichment/classification.test.ts
- src/server/ai-enrichment/classification-mapping.test.ts
- src/server/ai-enrichment/index.ts
- src/server/ai-enrichment/service.ts
- src/server/ai-enrichment/service.test.ts
- tests/api/inquiry-classification-route.test.ts

## Change Log

- 2026-06-19: Created ready-for-dev story context for Story 2.3.
- 2026-06-19: Applied Party Mode hardening for advisory candidate semantics, confidence thresholds, non-mutation, reruns, API response shape, and test evidence.
- 2026-06-19: Implemented config-bound advisory classification service, deterministic adapter seam, contract mapping, proof API route, focused service/mapping/API tests, and final verification.
- 2026-06-19: Applied accepted code review patches, expanded regression coverage, and moved Story 2.3 to done.

## Open Questions

- None blocking. Treat Story 2.3 as a config-bound classification execution slice that persists reviewable AI suggestion data and preserves canonical qualification/routing boundaries.
