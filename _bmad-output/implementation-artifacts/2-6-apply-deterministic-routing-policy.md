---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.6: Apply Deterministic Routing Policy

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an operations lead,
I want routing decisions made by deterministic policy over AI qualification output and business configuration,
so that routine inquiries are automatically assigned only when safe.

## Acceptance Criteria

1. Given an inquiry has a current accepted eligible AI qualification result from `AiQualificationRepository.findCurrentByInquiryId`, when confidence is at or above the configured threshold, required fields are present, no blocking risk flags exist, and a configured route target exists in the AI result's bound configuration snapshot, then the system automatically routes or assigns the inquiry to the configured owner, queue, team, or workflow, and the route decision records reason, AI confidence, deterministic policy decision, assignment mode, source AI result id, configuration version, and timestamp.
2. Given an inquiry is missing required fields, has low confidence, contains blocking risk flags, has a missing route target, has conflicting extracted fields, or falls outside configured categories, when routing policy runs, then the system holds the inquiry for staff review or escalation when a safe canonical hold can be written, and it records a named primary reason from the closed policy reason vocabulary plus secondary reasons where useful.
3. Given no current accepted eligible AI qualification result exists, the current result is stale, rejected, failed, pending, wrong-config, classification-only without extraction coverage, or otherwise ineligible, when routing policy runs, then the system returns a no-write policy result with a bounded reason such as `no_current_ai_result` or `routing_input_required`; it must not scan history for an older accepted fallback.
4. Given a manual or staff-confirmed canonical route already exists before or during policy application, when routing policy runs, then the system must not overwrite the existing canonical route or assignment and must return a protected/skipped policy result explaining that staff authority wins.
5. Given routing policy makes or skips a decision, when the inquiry is updated or the API responds, then AI qualification output remains separate from canonical inquiry values and the routing decision, and the system can explain what the AI suggested, what the deterministic policy decided, why it decided that, and whether canonical state changed.
6. Given the same current AI result, configuration snapshot, and unchanged canonical state are evaluated more than once, when routing policy is retried or called concurrently, then the result is idempotent and does not create duplicate assignments, route/hold records, or proof metadata.

## Tasks / Subtasks

- [x] Add a deterministic routing policy boundary. (AC: 1, 2, 3, 5)
  - [x] Add `src/server/routing` with `policy.ts`, `index.ts`, and focused types or schemas as needed.
  - [x] Add `applyDeterministicRoutingPolicyForInquiry(inquiryId, options)` or a close equivalent.
  - [x] Load the inquiry through `InquiryRepository.findById`.
  - [x] Load the exact `BusinessConfigVersion` using the inquiry's snapshotted `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion`; never use active/default config for policy evaluation.
  - [x] Load the newest/current AI result only through `AiQualificationRepository.findCurrentByInquiryId(inquiryId)`.
  - [x] Require a current accepted AI result that matches the inquiry config snapshot and contains a valid primary category, extracted-field coverage, confidence, advisory route metadata, and review/risk metadata.
  - [x] Treat missing current result, rejected/failed/pending current result, stale or superseded accepted result, wrong-config accepted result, classification-only result without extraction coverage, and guidance-only result without preserved qualification data as ineligible; do not scan history for an older accepted fallback.
  - [x] Return a bounded no-write result such as `no_current_ai_result` or `routing_input_required` for ineligible current results.
- [x] Evaluate policy from trusted AI data plus snapshotted configuration. (AC: 1, 2, 3, 5)
  - [x] Use `config.confidencePolicy.autoRouteMinConfidence` as the minimum confidence for automatic routing.
  - [x] Recompute required-field coverage from `config.requiredFieldRules`, `config.fieldDefinitions`, `aiResult.extractedFields`, and `aiResult.missingFieldKeys`; do not trust `missingFieldKeys` alone if it contradicts extracted field state.
  - [x] Treat a required field as covered only when it is provided with a usable value matching the configured type at or above `staffReviewBelowConfidence`, or marked `not_applicable` with a bounded rationale.
  - [x] Use the configured `routingRules` route target for the primary category. `aiResult.suggestedRoute` is advisory evidence only and must match the configured route if present.
  - [x] Ignore `suggestedNextStep`, follow-up guidance text, recommended next questions, staff-facing explanation text, approved response guidance, and customer reply drafts for routing decisions. Guidance may add stricter review/risk cues, but text is not routing evidence.
  - [x] Block automatic routing when `enforcedHumanReviewRequired` is true, confidence is below auto-route threshold, required fields are missing, any blocking risk/review key is present, no configured route exists, route target is missing, the category is unsupported, or field state is contradictory.
  - [x] Fail closed: uncertain configuration or accepted-result contradictions become held policy results, not automatic routes.
- [x] Persist canonical qualification and route results through the existing canonical boundary. (AC: 1, 2, 4, 5, 6)
  - [x] Reuse `src/server/qualification` repository contracts and existing `InquiryQualification`, `InquiryQualificationField`, and `InquiryRouteResult` persistence instead of creating a parallel route store.
  - [x] Do not call `saveManualQualification` for routing-policy promotion or holds, because that path emits manual/staff semantics. Either add a small system-policy save helper under `src/server/qualification` or build a validated `PersistQualificationInput` directly and save with events through the qualification repository.
  - [x] Convert accepted AI extracted fields into canonical `InquiryQualificationField` values only after policy evaluation passes validation. Preserve field value modes, required flags, missing flags, and bounded notes/rationale where the canonical shape supports them.
  - [x] Write `InquiryRouteResult` with `assignmentMode: "rule_based"` for policy decisions, `decision: "routed"` for safe auto-routes, and `decision: "held"` for review/escalation outcomes.
  - [x] Record route target key from the configured route target. Leave `ownerId` and `workflowKey` null unless existing configuration semantics clearly supply them; do not invent owners.
  - [x] Persist confidence as `InquiryRouteResult.policyConfidence` (nullable numeric) and mirror it in route/hold event metadata as `policyConfidence`. If implementation deliberately avoids a schema change, event metadata must be the named durable confidence source, the API must return it, and tests must prove it cannot be lost from the policy proof.
  - [x] Distinguish `aiConfidence` from the accepted AI result and `policyDecision` from deterministic route/hold/protected/no-change outcomes.
  - [x] Preserve prior staff authority: do not overwrite an existing canonical route whose current `assignmentMode` is `manual` or `staff_confirmed` unless a future explicit staff override flow requests it. Return `manual_route_protected` with no canonical write for that case.
  - [x] Define behavior for existing route states: `manual` and `staff_confirmed` are protected no-writes; current `rule_based` or `system_auto` decisions may be idempotently returned or replaced only when the current AI result/config/canonical version changed; existing `held` may be recomputed only when not staff-confirmed; `unassigned` may be routed or held.
  - [x] Allow rerun replacement only when no canonical qualification exists or the existing current route is `rule_based`, and guard reruns with an expected-current route or qualification version when available.
  - [x] Make repeated calls for the same current AI result, same config snapshot, and unchanged canonical route state idempotent: return the existing policy result and do not duplicate route snapshots, assignments, or events.
- [x] Define deterministic route and hold outcomes. (AC: 1, 2, 3, 4, 6)
  - [x] Use a closed policy reason vocabulary: `manual_route_protected`, `no_current_ai_result`, `unsupported_category`, `blocking_risk`, `conflicting_fields`, `missing_required_fields`, `low_confidence`, `route_target_missing`, `configuration_error`, `closed_inquiry`, and `escalated_inquiry_locked`.
  - [x] Record one primary reason and optional secondary reasons. Primary reason precedence is: `manual_route_protected`, `no_current_ai_result`, `unsupported_category`, `blocking_risk`, `conflicting_fields`, `missing_required_fields`, `low_confidence`, `route_target_missing`, `configuration_error`, `closed_inquiry`, `escalated_inquiry_locked`.
  - [x] Safe auto-route outcome: confidence >= `autoRouteMinConfidence`, complete required fields, no blocking risk/review keys, configured route target exists, inquiry is not `Closed` or already `Escalated`, and no staff-confirmed/manual route is being overwritten.
  - [x] Missing required fields: hold with `holdReasonKey: "missing_required_fields"` and default status `Needs Info`.
  - [x] Confidence below `autoRouteMinConfidence`: hold with `holdReasonKey: "low_confidence"`. Use `Escalated` when confidence is below `humanEscalationBelowConfidence`; otherwise use `Ready for Review`.
  - [x] Blocking risk or review key: map configured escalation rules and hold reasons to a named hold reason. Commitment, technical, commercial, urgent, sensitive, or human-escalation cases must not auto-route.
  - [x] No configured route target: hold with `holdReasonKey: "route_target_missing"` and status `Ready for Review`.
  - [x] Unsupported category or snapshot mismatch: hold with `unsupported_category` or `configuration_error` when a safe canonical hold can be written; otherwise return a no-write API result without writes.
  - [x] Conflicting extracted fields means accepted AI extracted qualification fields conflict with existing staff-confirmed canonical qualification fields for the same inquiry. Hold with `conflicting_fields` or reject as `routing_input_required`; never auto-route from contradictory data.
  - [x] Closed inquiries must not be changed by automatic policy. Escalated inquiries must not become auto-confirmed `Assigned` by policy.
- [x] Add bounded route/audit metadata without expanding into all of Story 2.7. (AC: 1, 2, 5, 6)
  - [x] Reuse `route_decided`, `hold_created`, and `status_changed` events where possible.
  - [x] Keep event vocabulary bounded. If subtypes are needed, use stable policy event keys in metadata such as `routing_policy_auto_routed`, `routing_policy_held_for_review`, `routing_policy_skipped_manual_route`, `routing_policy_skipped_stale_ai_result`, and `routing_policy_idempotent_no_change`.
  - [x] Avoid emitting `manual_qualification_saved` for a purely system policy decision unless the event name is changed or metadata makes the source unambiguous. Staff/manual and system/policy events must remain distinguishable.
  - [x] Extend route/hold event metadata as needed with bounded policy proof fields: `sourceAiResultId`, `aiPrimaryCategoryKey`, `aiSuggestedRouteTargetKey`, `policyRouteTargetKey`, `policyDecision`, `policyConfidence`, `autoRouteThreshold`, `blockingReasons`, `missingFieldKeys`, `riskFlagKeys`, `reviewReasonKeys`, `assignmentMode`, `reason`, and config version.
  - [x] Do not store raw original messages, raw prompts, raw model responses, raw connector payloads, attachment contents, OCR, file contents, or unbounded AI traces in routing metadata.
  - [x] Persist qualification, route result, status update, and events atomically. If any required write fails, no partial canonical route/hold or status update may remain visible.
- [x] Add a thin proof API for the policy run. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add `POST /api/inquiries/[inquiryId]/routing-policy` or a clearly named sibling route.
  - [x] The request body should be empty or actor metadata only unless explicit Zod-validated options are added.
  - [x] Keep the route handler thin: parse JSON, call the routing policy service, and map malformed payloads, unknown inquiry, no eligible current AI result, staff/manual overwrite conflicts, snapshot conflicts, and atomic failures to safe JSON responses.
  - [x] Status mapping: `201` for newly saved routed/held policy decision, `200` for idempotent no-op or already-decided unchanged current rule-based decision, `400` for invalid request shape, `404` for unknown inquiry, `409` for protected staff/manual canonical state or write-time stale/protected race, `422` for no current accepted eligible AI result or invalid policy inputs, and `500` only for unexpected failures with no partial write.
  - [x] Response outcomes must distinguish `auto_routed`, `held_for_review`, `already_decided`, `manual_route_protected`, `no_current_ai_result`, and `routing_input_required`.
  - [x] Return a compact `routingPolicy` summary: route result id, qualification id, source AI result id, decision, outcome, route target key, hold reason key, assignment mode, policy confidence, thresholds, required-field outcome, blocking-risk outcome, reason, blocking reasons, missing field keys, risk/review keys, config version, previous status, current status, and whether canonical state changed.
  - [x] Quote bracketed route paths in shell commands, for example `'src/app/api/inquiries/[inquiryId]/routing-policy/route.ts'`.
  - [x] Do not add UI unless a minimal proof surface is explicitly needed. If UI is added, make policy decisions visibly distinct from AI suggestions and staff confirmations.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add service/unit tests for the pure policy evaluator: auto-route, missing fields, low confidence, human escalation confidence, blocking risk, route target missing, unsupported category, conflicting field state, and route suggestion/config mismatch.
  - [x] Add service tests proving policy uses only the inquiry's snapshotted config and ignores active/default config drift.
  - [x] Add service tests proving the newest/current accepted AI result is required and older accepted fallback is not used after newer rejected/failed/pending/wrong-config/current guidance results.
  - [x] Add tests proving follow-up guidance text is ignored as routing evidence while guidance-added review/risk metadata can block auto-routing.
  - [x] Add canonical persistence tests proving safe auto-route writes `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, route/history metadata, and `Inquiry.status: "Assigned"` atomically.
  - [x] Add hold tests proving missing fields, low confidence, risk/commitment, no route, unsupported category, and configuration errors create named hold reasons and correct statuses.
  - [x] Add tests proving protected manual or staff-confirmed canonical routes are not overwritten by system policy.
  - [x] Add tests proving existing `rule_based`/`system_auto`, `held`, and `unassigned` canonical route states follow the allowed idempotent/recompute/write behavior.
  - [x] Add tests proving `Closed` and `Escalated` inquiries are not auto-routed as confirmed assignments.
  - [x] Add tests proving two concurrent calls against the same inquiry/result create one canonical decision and no duplicate evidence.
  - [x] Add event tests proving route/hold/status metadata contains source AI result id, AI suggestion, policy decision, reason, confidence, assignment mode, config version, and timestamp without raw message/model data.
  - [x] Add API tests for success, unknown inquiry, malformed request, no accepted current AI result, current rejected/failed AI result, protected staff/manual route, route target missing, low confidence hold, atomic failure, and idempotent rerun.
  - [x] Add conditional Prisma integration tests under `TEST_DATABASE_URL` only if durable schema or transaction behavior changes. Delete AI result, qualification, route, and event rows in dependency order.
  - [x] Add Playwright coverage only if visible UI changes are added.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` only if visible UI changes are included.

### Review Findings

- [x] [Review][Patch] Classification-only current AI results can be promoted into canonical holds [src/server/routing/policy.ts:421]
- [x] [Review][Patch] Human-review-required AI results can still auto-route [src/server/routing/policy.ts:474]
- [x] [Review][Patch] Policy reason precedence and secondary reason proof are incomplete [src/server/routing/policy.ts:483]
- [x] [Review][Patch] Safe auto-route can leave the inquiry `In Progress` instead of `Assigned` [src/server/routing/policy.ts:597]
- [x] [Review][Patch] Concurrent first-time policy calls can duplicate route records or fail idempotency [src/server/routing/policy.ts:175]
- [x] [Review][Patch] Inquiry status can change to protected states after policy reads and before save [src/server/qualification/repository.ts:220]
- [x] [Review][Patch] Existing rule-based routes with drifted status are reported as already decided [src/server/routing/policy.ts:765]
- [x] [Review][Patch] Closed-inquiry API responses return `422` instead of the policy-table `409` [src/app/api/inquiries/[inquiryId]/routing-policy/route.ts:42]
- [x] [Review][Patch] String `Infinity` can satisfy configured number fields [src/server/routing/policy.ts:1177]
- [x] [Review][Defer] Add staff access controls before exposing the routing-policy proof API [src/app/api/inquiries/[inquiryId]/routing-policy/route.ts:14] - deferred, pre-existing

## Dev Notes

### Current Repository State

- Epic 1 is complete and Epic 2 is in progress in `_bmad-output/implementation-artifacts/sprint-status.yaml`.
- Stories 2.1 through 2.5 are `done`. Story 2.6 is the first Epic 2 slice that should promote valid AI-derived qualification data into canonical route/hold state by deterministic policy.
- Story 2.1 established `src/server/qualification` as the canonical boundary for staff/policy-confirmed qualification, structured fields, route results, assignment mode, hold/status semantics, stale-save guards, and atomic event persistence.
- Story 2.2 established `src/server/ai-enrichment` as the AI suggestion boundary with strict Zod validation, `InquiryAiQualificationResult`, accepted/rejected history, current-result lookup, and atomic AI result plus event persistence.
- Story 2.3 added config-snapshot-bound advisory classification and `POST /api/inquiries/[inquiryId]/classification`. Advisory route target suggestions must not be treated as confirmed route decisions.
- Story 2.4 added config-snapshot-bound field extraction, required-field missing detection, readiness metadata, `POST /api/inquiries/[inquiryId]/field-extraction`, and status-suppressed AI persistence.
- Story 2.5 added safe follow-up guidance, `POST /api/inquiries/[inquiryId]/follow-up-guidance`, guidance provenance, stricter safety review metadata, and no canonical route/status mutation.
- The working tree is dirty because Epic 2 implementation files are present and untracked/modified relative to the old git baseline. Treat the local files as the implementation baseline and do not revert unrelated work.
- Current git `HEAD` during story creation is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`).
- No `project-context.md` exists in this checkout; use planning artifacts, implementation artifacts, and live source files as project context.

### Previous Story Intelligence To Preserve

- `src/server/qualification` owns canonical truth. `InquiryQualification` is the current canonical qualification snapshot; `InquiryRouteResult` records canonical route/hold outcomes; `assignmentMode` distinguishes `manual`, `rule_based`, and `staff_confirmed`.
- `src/server/ai-enrichment` owns reviewable AI suggestion history. `InquiryAiQualificationResult` is not canonical route truth, even when it has accepted classification, extraction, guidance, confidence, risk, and advisory route data.
- `validateAndSaveAiQualificationOutput` validates and persists AI outputs only. It must not be repurposed to confirm canonical route decisions.
- `AiQualificationRepository.findCurrentByInquiryId` returns the newest result by sequence/time. Story 2.6 must use that current-result gate and must not search history for a more convenient accepted result.
- Story 2.5 guidance may preserve valid extraction data and add stricter review/risk data, but its `suggestedNextStep` text must not decide routing.
- The existing `QualificationRepository.saveSnapshotWithEvents` already gives the right atomic persistence primitive for canonical qualification, route result, status update, and audit events.
- Current `computeQualificationDraft` can handle manual/no-AI missing-field and route-rule decisions, but it does not consider AI confidence, risk flags, enforced review, or current AI-result eligibility. Story 2.6 needs a policy evaluator instead of blindly routing through that helper.
- Existing route/hold/status events are strict; extending metadata requires updating `src/server/status-audit/schema.ts` and tests in lockstep.

### Story 2.6 Implementation Shape

The desired shape is:

1. `applyDeterministicRoutingPolicyForInquiry(inquiryId, options)` loads the inquiry and exact config snapshot.
2. The service loads the newest/current AI result through `AiQualificationRepository.findCurrentByInquiryId`.
3. The service validates current-result eligibility: accepted, config-snapshot-matched, primary category in snapshot, extraction coverage present, confidence present, and no accepted-result contradictions.
4. A pure policy evaluator computes `routed` or `held` from config thresholds, required-field coverage, route rules, risk/review metadata, current inquiry status, and existing canonical assignment authority.
5. The service maps accepted AI fields into canonical qualification fields only after policy evaluation chooses a safe write.
6. The service persists canonical qualification, route result, status update, and route/hold/status events through `QualificationRepository.saveSnapshotWithEvents` or an equivalent transaction-backed helper.
7. The proof API returns a compact policy summary and does not expose full inquiry, full AI result, raw messages, prompts, or unbounded validation internals.

Recommended service result shape:

```ts
type RoutingPolicyResult = {
  inquiry: InquiryRecord;
  qualification: QualificationRecord | null;
  routeResult: RouteResultRecord | null;
  sourceAiResultId: string | null;
  decision: "routed" | "held" | "no_change";
  outcome:
    | "auto_routed"
    | "held_for_review"
    | "already_decided"
    | "manual_route_protected"
    | "no_current_ai_result"
    | "routing_input_required";
  routeTargetKey: string | null;
  holdReasonKey: string | null;
  primaryReasonKey: string | null;
  secondaryReasonKeys: string[];
  assignmentMode: "rule_based" | null;
  aiConfidence: number | null;
  policyConfidence: number | null;
  autoRouteMinConfidence: number;
  requiredFieldOutcome: "complete" | "missing" | "not_evaluated";
  blockingRiskOutcome: "clear" | "blocked" | "not_evaluated";
  reason: string;
  blockingReasons: string[];
  missingFieldKeys: string[];
  riskFlagKeys: string[];
  reviewReasonKeys: string[];
  aiSuggestedRouteTargetKey: string | null;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  previousStatus: InquiryRecord["status"];
  currentStatus: InquiryRecord["status"];
  canonicalStateChanged: boolean;
};
```

### Policy Decision Table

| Condition | Decision | Hold reason | Status | Write behavior |
| --- | --- | --- | --- | --- |
| Unknown inquiry | none | none | unchanged | `404`; no writes |
| No current accepted eligible AI result | no change | `no_current_ai_result` | unchanged | `422`; no writes |
| Current AI result is rejected, failed, pending, stale, superseded, wrong-config, or classification-only | no change | `routing_input_required` | unchanged | `422`; no writes |
| Current AI result config does not match inquiry snapshot | no change | `configuration_error` | unchanged | `409` or `422`; no writes unless a safe `configuration_error` hold can be proven |
| Existing canonical route is `manual` or `staff_confirmed` before/during write | no change | `manual_route_protected` | unchanged | `409`; do not overwrite staff authority |
| Existing current `rule_based` decision matches same AI result and config | no change | unchanged | unchanged | `200`; return compact idempotent summary, no duplicate writes |
| Existing current `held` decision is system policy and inputs changed | held or routed | recomputed | recomputed | Recompute only when not staff-confirmed and protected by expected-current route/version |
| Inquiry is `Closed` | no change | `closed_inquiry` | unchanged | `409`; no automatic writes |
| Inquiry is already `Escalated` and policy would route | held/no change | `escalated_inquiry_locked` | `Escalated` | Do not auto-confirm assignment |
| Missing required fields | held | `missing_required_fields` | `Needs Info` | Save canonical hold atomically |
| Confidence below `humanEscalationBelowConfidence` | held | `low_confidence` | `Escalated` | Save canonical hold atomically |
| Confidence below `autoRouteMinConfidence` | held | `low_confidence` | `Ready for Review` | Save canonical hold atomically |
| Blocking risk/review key exists | held | `blocking_risk` plus configured secondary key | `Ready for Review` or `Escalated` | Save canonical hold atomically |
| No matching configured route target | held | `route_target_missing` | `Ready for Review` | Save canonical hold atomically |
| Unsupported category | held or no change | `unsupported_category` | `Ready for Review` or unchanged | Save only if safe and validated |
| Conflicting extracted fields | held or no change | `conflicting_fields` | `Ready for Review` or unchanged | Save only if safe and validated |
| Complete, high-confidence, low-risk, route configured | routed | null | `Assigned` | Save canonical rule-based route atomically |
| Same current rule-based decision already exists | no change | unchanged | unchanged | Return compact idempotent summary |

### Current Files To Read Before Editing

- `src/server/qualification/schema.ts`
  - Current state: canonical manual qualification payload validation, field value normalization, missing-field computation, deterministic no-AI routing, assignment mode rules, and route/status consistency.
  - This story changes: possibly add a system-policy draft helper, route confidence support, or reusable field normalization helpers.
  - Preserve: canonical/staff authority, field type bounds, route/status consistency, and rejection of contradictory manual inputs.
- `src/server/qualification/service.ts`
  - Current state: `saveManualQualification` loads inquiry/config, computes draft, builds qualification/route/status events, and saves atomically.
  - This story changes: extract or add shared event-building/atomic-save helpers for system policy if useful.
  - Preserve: manual proof path behavior and actor hardening.
- `src/server/qualification/repository.ts`
  - Current state: in-memory and Prisma canonical qualification repositories, route-result history, current route pointer, atomic save-with-events, and rollback on event/status failure.
  - This story changes: add route confidence persistence only if schema support is added; otherwise reuse unchanged.
  - Preserve: in-memory/Prisma parity, current route pointer, and rollback behavior.
- `src/server/qualification/types.ts`
  - Current state: canonical persistence input, saved snapshot, repository interface, and save-with-events options.
  - This story changes: add route confidence to persistence inputs if route results store it.
- `src/server/ai-enrichment/schema.ts`
  - Current state: strict AI qualification contract and result record schema with accepted/rejected invariants, confidence, risk flags, advisory route, and suggested next step.
  - This story changes: none expected.
  - Preserve: AI output remains reviewable suggestion data, not canonical route truth.
- `src/server/ai-enrichment/repository.ts`
  - Current state: newest/current AI-result lookup and atomic AI result persistence with expected-current support.
  - This story changes: none expected.
  - Preserve: newest-result semantics and rejected-result hygiene.
- `src/server/ai-enrichment/field-extraction.ts`
  - Current state: extraction required-field coverage and readiness computation.
  - This story changes: reuse logic only if cleanly shared; otherwise mirror carefully in routing-policy tests.
  - Preserve: extraction service remains suggestion-only and status-suppressed.
- `src/server/ai-enrichment/follow-up-guidance.ts`
  - Current state: guidance current-result gate, guidance-result mapping, review/risk metadata, and strict no canonical mutation.
  - This story changes: none expected.
  - Preserve: guidance text is ignored by routing policy.
- `src/server/configuration/schema.ts`
  - Current state: validates categories, required fields, route targets, routing rules, hold reasons, escalation rules, confidence policy, and approved response guidance.
  - This story changes: none expected.
  - Preserve: active/default semantics and cross-reference validation.
- `src/server/configuration/seed-data.ts`
  - Current state: owns real route targets, routing rules, hold reasons, escalation rules, and confidence thresholds for `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - This story changes: tests should use seeded configurations through repositories/services.
- `src/server/status-audit/schema.ts`
  - Current state: strict event types and metadata for foundational events, manual qualification, route/hold/status events, and AI qualification events.
  - This story changes: likely extend route/hold metadata with bounded policy proof fields and confidence.
  - Preserve: strict metadata validation and no raw message/model/customer payload duplication.
- `src/server/status-audit/repository.ts`
  - Current state: in-memory and Prisma event repositories with `createMany`, ordering, filters, and cloning.
  - This story changes: none expected beyond schema compatibility.
- `prisma/schema.prisma`
  - Current state: `InquiryRouteResult` has route/hold fields and timestamps but no confidence column.
  - This story changes: likely add route confidence/policy confidence if route decision confidence must be first-class and queryable.
  - Preserve: `InquiryAiQualificationResult` remains separate from canonical route state.
- `src/app/api/inquiries/[inquiryId]/qualification/route.ts`
  - Current state: manual `GET`/`PUT` proof route.
  - This story changes: none expected; use as error-mapping reference but do not overload it with policy execution.
- `src/app/api/inquiries/[inquiryId]/field-extraction/route.ts`
- `src/app/api/inquiries/[inquiryId]/follow-up-guidance/route.ts`
  - Current state: thin proof routes for AI enrichment steps with compact responses.
  - This story changes: use as proof API response and validation pattern.

### Recommended New Files

- `src/server/routing/policy.ts`
- `src/server/routing/index.ts`
- `src/server/routing/policy.test.ts`
- `src/app/api/inquiries/[inquiryId]/routing-policy/route.ts`
- `tests/api/inquiry-routing-policy-route.test.ts`
- `tests/integration/routing-policy-persistence.test.ts` only if durable Prisma behavior changes
- `prisma/migrations/0008_*` only if adding route confidence or other durable route fields

### Scope Boundaries

- Do not implement new AI classification, extraction, guidance generation, OpenAI calls, prompts, streaming, queues, retries, or model-selection UI.
- Do not use `suggestedNextStep` text, guidance prompt text, approved response guidance text, or customer-facing reply drafts as route evidence.
- Do not overwrite manual or staff-confirmed canonical route decisions by default.
- Do not build Epic 3 correction/override UX, queue/detail workbench, saved views, staff assignment directory, role permissions, or full stale-update conflict UI.
- Do not build Epic 4 reporting calculations, even if route confidence is persisted for future reporting.
- Do not build the full Story 2.7 event suite beyond the route/hold/status proof metadata needed to satisfy this story.
- Do not add broad auth/RBAC work. Keep proof-route staff access control in `deferred-work.md` if it is already a cross-cutting deferred concern.
- Do not add dependency or framework upgrades.

### Latest Technical Notes

- Current installed versions from `npm ls --depth=0` on 2026-06-21: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, TypeScript `5.9.3`, ESLint `9.39.4`.
- npm metadata checked on 2026-06-21: Next `16.2.9`, React `19.2.7`, Prisma `7.8.0`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, TypeScript `6.0.3`, ESLint `10.5.0`.
- Prisma `7.8.0`, TypeScript `6.0.3`, and ESLint `10.5.0` are major-version upgrades relative to the repo. Do not upgrade them for this story.
- The repo does not install `openai`; adding it is out of scope.
- Use the existing Next App Router, Zod, Prisma, Vitest, and conditional Prisma-test patterns.

### Testing Requirements

- Use in-memory repositories for fast unit, service, and API tests.
- Seed real configuration values through `seedBusinessConfigurations`; do not create fake configs that skip schema validation.
- Test against `generic-operations-demo@1.0.0` by default, and use `home-services-demo@1.0.0` for snapshot-binding and vocabulary-drift tests.
- Keep tests deterministic: stable blocking reason order, stable missing-field order, stable risk/review key order, and stable route summary response shape.
- Add conditional Prisma tests only behind `TEST_DATABASE_URL` and skip cleanly when absent.
- If a migration is added, run and verify `npm run db:generate`.

### Required Test Evidence

Before moving the story to review, the implementation must show evidence for:

- Happy path auto-route: accepted current extraction for a complete `service_job_request` at or above `autoRouteMinConfidence`, no risks, configured route target `service_operations`; canonical route is `routed`, assignment mode `rule_based`, status `Assigned`, and source AI result id is recorded.
- Confidence hold: complete fields but confidence below `autoRouteMinConfidence` holds with `low_confidence`; below `humanEscalationBelowConfidence` escalates.
- Missing-field hold: missing required fields hold with `missing_required_fields`, status `Needs Info`, and no route target is confirmed.
- Risk/commitment hold: commitment, technical, commercial, urgent, or sensitive risk/review keys block auto-route and map to a configured hold reason.
- Route target missing: category without a valid routing rule or route target holds with `route_target_missing`.
- Config drift: inquiry snapshotted to generic config still uses generic route targets after active/default config changes.
- Home-services snapshot: `repair_request` uses `dispatch_queue`; generic-only route/category assumptions do not leak.
- Current-result gate: missing/rejected/failed/pending/stale/wrong-config/classification-only current AI result returns no-write `no_current_ai_result` or `routing_input_required` and no older accepted fallback is used.
- Follow-up guidance ignored: a current guidance result with safe reply text does not route from text; only preserved qualification data plus stricter risk/review metadata affects policy.
- Staff authority preserved: existing `manual` or `staff_confirmed` canonical route is not overwritten by system policy.
- Idempotency and races: repeated calls for the same current AI result/config/canonical state return `already_decided` without duplicate route/hold records, and a manual/staff-confirmed route that appears before or during write returns `manual_route_protected`.
- Closed/escalated guard: `Closed` is unchanged and `Escalated` is not auto-routed as confirmed.
- Atomicity: injected qualification, route, status, or event failure leaves no partial canonical route/hold and no unintended status mutation.
- Event proof: route/hold/status events include source AI result id, AI suggestion, policy decision, confidence, reason, assignment mode, config version, and timestamp without raw customer/model data.
- API proof route: success, no-op/idempotent rerun, unknown inquiry, malformed request, no eligible AI result, protected manual route, route target missing, low confidence, and atomic failure status mappings.

### Acceptance Test Matrix

| Case | Input | Expected result |
| --- | --- | --- |
| Complete service auto-route | Generic current accepted extraction for `service_job_request`, all required fields covered, confidence `0.9`, no risk flags | Canonical `InquiryQualification` plus `InquiryRouteResult` saved; `routeTargetKey: service_operations`, `assignmentMode: rule_based`, status `Assigned`, source AI result id and confidence recorded. |
| Complete but below auto threshold | Same as above with confidence `0.8` | Held with `low_confidence`, status `Ready for Review`, no confirmed route target. |
| Human escalation confidence | Confidence below `humanEscalationBelowConfidence` | Held with `low_confidence`, status `Escalated`. |
| Missing required fields | Current accepted extraction lists `contact_details` or `site_or_location` missing | Held with `missing_required_fields`, status `Needs Info`. |
| Commitment risk | Complete fields but risk flag or review key maps to `commitment_requested` | Held/escalated for staff review; no auto-route. |
| Confidence equals threshold | Complete current accepted extraction has confidence exactly equal to `autoRouteMinConfidence`, no risks, configured route | Auto-routed if all other gates pass. |
| Confidence just below threshold | Complete current accepted extraction has confidence below `autoRouteMinConfidence` by the smallest supported amount | Held with `low_confidence`, status `Ready for Review`. |
| Route target missing | Primary category has no valid configured routing rule or target | Held with `route_target_missing`, status `Ready for Review`. |
| Suggested route mismatch | AI suggested route differs from config route | Hold/reject as configuration contradiction; no auto-route. |
| Snapshot drift | Default config changes after inquiry capture | Policy uses the inquiry snapshot route rules and thresholds only. |
| Current rejected AI result | Older accepted extraction exists, newest result is rejected | No-write `routing_input_required`; no fallback and no canonical write. |
| Current pending/stale/wrong-config result | Older accepted extraction exists but newest/current result is pending, stale, or bound to another config | No-write `routing_input_required`; no fallback and no canonical write. |
| Guidance current result | Newest accepted guidance preserves extraction but contains customer prompt | Policy ignores prompt text and routes/holds only from category, fields, confidence, risk/review, and config. |
| Existing staff-confirmed route | Canonical current route is `staff_confirmed` | Policy does not overwrite; returns conflict or no-op summary. |
| Existing manual route | Canonical current route is `manual` | Policy returns `manual_route_protected`, no canonical write, and no status mutation. |
| Idempotent rerun | Same current AI result, same config snapshot, and unchanged rule-based canonical route are posted twice | Second call returns `already_decided`; no duplicate route/hold/event proof. |
| Concurrent manual route race | Staff-confirmed route appears after policy reads but before write | Policy write fails closed or returns `manual_route_protected`; staff route remains canonical. |
| Unsupported category | High-confidence complete AI result has primary category outside bound config snapshot | Held/no-write with `unsupported_category`; no auto-route. |
| Conflicting extracted fields | AI extracted field conflicts with existing staff-confirmed canonical field for the same inquiry | Held/no-write with `conflicting_fields`; no auto-route. |
| Atomic event failure | Event repository fails during save | No canonical route/hold/status write remains visible. |

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Policy/service/API tests prove high-confidence, complete, low-risk current AI result routes to the configured target with assignment mode, confidence, reason, config version, timestamp, canonical status, and source AI result id recorded. |
| AC2 | Policy/service/API tests prove missing fields, low confidence, blocking risks, route target missing, conflicting field state, and unsupported category produce named holds or safe conflicts without automatic assignment. |
| AC3 | Current-result/API tests prove missing, stale, rejected, failed, pending, wrong-config, and classification-only current results produce no-write bounded outcomes and never fall back to older accepted history. |
| AC4 | Service/API/concurrency tests prove manual and staff-confirmed canonical routes are protected before and during policy application. |
| AC5 | Persistence/event/API tests prove `InquiryAiQualificationResult` remains separate from canonical qualification/route data and the response/events explain AI suggestion versus deterministic policy decision and whether canonical state changed. |
| AC6 | Service/API/event tests prove idempotent retries and concurrent calls return one canonical decision with no duplicate assignments, route/hold records, or proof metadata. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.6-Apply-Deterministic-Routing-Policy]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-and-Human-Confirmation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Functional-Requirements]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.4-Routing-and-Exception-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#8-AI-Decision-Flow]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#9-Initial-Routing-Rules]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#15-Quality-and-Verification-Plan]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Flow-2-Safe-auto-route-stays-visible-and-correctable]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/2-1-establish-manual-qualification-and-routing-baseline.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-2-define-the-ai-qualification-contract.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-3-classify-inquiries-using-active-business-configuration.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-4-extract-configured-fields-and-detect-missing-information.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-5-generate-safe-follow-up-guidance.md#Dev-Notes]
- [Source: prisma/schema.prisma]
- [Source: src/server/qualification/schema.ts]
- [Source: src/server/qualification/service.ts]
- [Source: src/server/qualification/repository.ts]
- [Source: src/server/ai-enrichment/schema.ts]
- [Source: src/server/ai-enrichment/repository.ts]
- [Source: src/server/ai-enrichment/field-extraction.ts]
- [Source: src/server/ai-enrichment/follow-up-guidance.ts]
- [Source: src/server/configuration/schema.ts]
- [Source: src/server/configuration/seed-data.ts]
- [Source: src/server/status-audit/schema.ts]
- [Source: package.json#scripts]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- 2026-06-21: Red test run confirmed missing routing boundary/API imports failed as expected: `npm test -- src/server/routing/policy.test.ts tests/api/inquiry-routing-policy-route.test.ts`.
- 2026-06-21: Focused routing/API suite passed: `npm test -- src/server/routing/policy.test.ts tests/api/inquiry-routing-policy-route.test.ts` (14 passed).
- 2026-06-21: Final verification passed: `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm test` (200 passed, 9 skipped), and `npm run build`.
- 2026-06-21: Code review patch verification passed: `npm test -- src/server/routing/policy.test.ts tests/api/inquiry-routing-policy-route.test.ts` (19 passed), `npm run lint`, `npm run typecheck`, `npm run db:generate`, `npm test` (205 passed, 9 skipped), and `npm run build`.

### Implementation Plan

- Add a `src/server/routing` policy boundary that loads inquiry, snapshotted config, current AI result, prior canonical route state, and applies deterministic policy without consulting historical AI fallback results.
- Persist safe route/hold outcomes through `QualificationRepository.saveSnapshotWithEvents` with policy actor metadata, route/current-result guards, and bounded route/hold/status proof metadata.
- Add a thin `POST /api/inquiries/[inquiryId]/routing-policy` proof API returning a compact `routingPolicy` summary and safe status mapping.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Implemented deterministic routing policy service with current-result eligibility, snapshotted config evaluation, required-field recomputation, confidence/risk/route-target gates, protected manual/staff route handling, idempotent reruns, closed/escalated guards, and no-write input-required outcomes.
- Reused canonical qualification persistence for policy route/hold writes; no parallel route store or route-confidence schema migration was added. `policyConfidence` is persisted in bounded event metadata and returned by the proof API.
- Added bounded policy proof metadata to existing route/hold/status audit schemas and added `route_target_missing` as a configured hold reason while preserving the existing `no_route_match` hold reason.
- Added focused service and API tests covering auto-route, missing/low/risk holds, snapshot drift, home-services routing, route-target missing, rejected/wrong-config/classification-only current results, guidance-text ignoring, protected manual route, idempotency, closed/escalated guards, event proof, and atomic rollback.
- Resolved code review findings by blocking classification-only/all-missing current results from canonical writes, honoring human-review-required flags, enforcing policy reason precedence with secondary proof, assigning safe auto-routes to `Assigned`, hardening first-write concurrency and inquiry-status race guards, correcting idempotency with drifted status, returning `409` for closed policy attempts, and rejecting non-finite number field values.

### File List

- _bmad-output/implementation-artifacts/2-6-apply-deterministic-routing-policy.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- src/app/api/inquiries/[inquiryId]/routing-policy/route.ts
- src/server/configuration/seed-data.ts
- src/server/qualification/repository.ts
- src/server/qualification/types.ts
- src/server/routing/index.ts
- src/server/routing/policy.ts
- src/server/routing/policy.test.ts
- src/server/status-audit/schema.ts
- tests/api/inquiry-routing-policy-route.test.ts

## Change Log

- 2026-06-21: Implemented Story 2.6 deterministic routing policy, proof API, bounded audit metadata, focused verification, and final validation. Status set to review.
- 2026-06-21: Applied code review patches, reran final verification, and moved Story 2.6 to done.
