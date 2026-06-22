---
baseline_commit: acbdfe4040abd68c95c5dc28b23681db2699a3ac
---

# Story 2.5: Generate Safe Follow-Up Guidance

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a staff user,
I want suggested next steps or follow-up prompts for missing information,
so that staff can respond faster without the system making unsafe promises.

## Acceptance Criteria

1. Given an inquiry is missing required fields after accepted classification and field extraction, when safe follow-up guidance runs, then the system generates a `suggestedNextStep` as either a customer follow-up prompt for staff approval or an internal next-step note, the suggestion references missing fields plainly by snapshotted configured field labels, and the result exposes both field keys and labels for later UI/proof surfaces.
2. Given an inquiry requests a quote, technical advice, procurement commitment, installation date, design decision, compliance decision, service-resolution promise, availability promise, diagnosis, warranty decision, or same-day/arrival-time commitment, when guidance is generated, then the guidance avoids autonomous customer-facing commitments, keeps `requiresStaffApproval: true`, records the safety disposition, and records enforced staff-review semantics when confirmation is needed.
3. Given approved response guidance exists in the inquiry's snapshotted business configuration, when a suggested follow-up is generated, then the system uses only that snapshotted guidance and prohibited-commitment list as constraints, records the generated suggestion as reviewable AI result data with source-result provenance, and does not mutate canonical qualification, routing, owner/workflow, assignment, or confirmed status state.
4. Given active/default configuration changes after inquiry capture, when guidance runs, then it validates missing fields, approved guidance, prohibited commitments, route targets, hold reasons, and escalation keys only against the inquiry's captured `businessConfigVersionId`, `businessConfigKey`, and `businessConfigVersion`.
5. Given guidance runs more than once for the same inquiry, when each run completes, then each accepted run creates a new historical `InquiryAiQualificationResult` revision that becomes the newest current AI result only after atomic validation and save, preserves the prior classification/extraction data, and does not allow rejected or failed attempts to become a base for later guidance.
6. Given persistence, event recording, current-result validation, or safety validation fails, when guidance aborts, then no partially current guidance result, canonical qualification mutation, route mutation, owner/workflow mutation, assignment mutation, or unintended status mutation remains visible.

## Tasks / Subtasks

- [x] Add a config-snapshot-bound safe guidance execution boundary. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add `src/server/ai-enrichment/follow-up-guidance.ts`, exported through `src/server/ai-enrichment/index.ts`.
  - [x] Add `generateSafeFollowUpGuidanceForInquiry(inquiryId, options)` or an equivalent service entry point under `src/server/ai-enrichment`.
  - [x] Load the inquiry through `InquiryRepository.findById`, then load the exact `BusinessConfigVersion` using the inquiry's snapshotted key, version, and id.
  - [x] Load the current AI qualification result through `AiQualificationRepository.findCurrentByInquiryId` only; do not scan history for an older accepted fallback.
  - [x] Require the current result to be `accepted`, config-snapshot-matched, and suitable as a post-extraction or prior-guidance base using the Story 2.5 current-source eligibility rules. If current result is missing, rejected, failed, wrong-config, stale, classification-only, or lacks a valid primary category, return a conflict such as `guidance_input_required`.
  - [x] Preserve the base result's primary category, secondary tags, extracted fields, missing fields, confidence, rationale context, risk flags, suggested route, config version, and review semantics unless guidance-specific safety rules add stricter review.
  - [x] Recheck the current result immediately before save; if another classification, extraction, or guidance result became current during adapter work, abort without saving stale guidance.
- [x] Introduce a guidance adapter seam and deterministic config-bound implementation without production OpenAI access. (AC: 1, 2, 3, 4)
  - [x] Define a small adapter interface such as `SafeFollowUpGuidanceAdapter` that receives the inquiry, snapshotted config, current AI result, missing field definitions, approved response guidance, prohibited commitments, readiness values, bounded message text, sender/channel metadata, and attachment references.
  - [x] Define an explicit candidate shape before mapping into `AiQualificationOutput`: `suggestedNextStep`, `guidanceKind`, `guidanceRationale`, optional `guidanceConfidence`, optional `appliedGuidanceKeys`, `referencedMissingFields`, `safetyDisposition`, `unsafeCommitmentCategoriesAvoided`, and optional `riskFlags` / `reviewReasonKeys` that must map to configured hold or escalation keys.
  - [x] Implement a deterministic/demo adapter such as `ConfigSafeFollowUpGuidanceAdapter` that builds concise prompts from missing field labels and approved guidance. It may use simple templates; it must not require `OPENAI_API_KEY`, network access, prompt construction for live models, streaming, retries, queues, or background jobs.
  - [x] Generate `customer_follow_up_prompt` only when a safe staff-approval draft can be produced from bounded, configured context. Generate `internal_note` when the inquiry is too vague, too risky, or lacks enough contact/request context for a draft.
  - [x] Use configured field labels such as "Contact details" and "Site or location" in guidance text; avoid exposing raw field keys as the staff-facing wording unless the API response separately includes keys for machines.
  - [x] Do not include raw prompt text, raw model responses, unbounded adapter traces, raw customer payloads, file contents, OCR output, or inferred attachment contents in the generated suggestion or event metadata.
- [x] Map safe guidance back into the existing AI qualification result contract. (AC: 1, 2, 3, 5, 6)
  - [x] Build a full `AiQualificationOutput` candidate from the current accepted AI result and replace only `suggestedNextStep`, bounded guidance rationale/confidence where appropriate, and stricter risk/review metadata where safety requires it.
  - [x] Persist only through `validateAndSaveAiQualificationOutput`; do not create a second guidance persistence path or a new current-result pointer.
  - [x] The accepted guidance save must create a new `InquiryAiQualificationResult` revision that becomes current by the existing newest-result ordering only after validation, result insert, optional status path, and event writes all succeed.
  - [x] Persist available guidance data in existing `InquiryAiQualificationResult` fields (`suggestedNextStep`, `missingFieldKeys`, `riskFlags`, `reviewReasonKeys`, confidence/rationale, and config metadata). Store additional proof/provenance in bounded event metadata and route response unless implementation deliberately adds schema support.
  - [x] Keep `suggestedNextStep.requiresStaffApproval` fixed to `true`; never introduce an approved/autosend/autocommit state.
  - [x] Set `suggestedNextStep.kind` to `customer_follow_up_prompt` for reviewable customer-draft prompts and `internal_note` for non-customer operational guidance.
  - [x] Keep missing-field arrays and extracted-field suggestions as the source of truth from Story 2.4; guidance must not recompute field extraction or silently satisfy missing fields.
  - [x] Preserve `suggestedRoute` as advisory only. Story 2.6 owns deterministic routing policy over valid qualification output.
  - [x] Use `suppressStatusMutation: true` unless implementation deliberately proves the existing AI review status path is required and safe for this slice; either way, canonical qualification and route records must not change.
- [x] Enforce response-guidance and commitment-safety constraints. (AC: 1, 2, 3, 4)
  - [x] Pull `approvedResponseGuidance` from the inquiry's snapshotted config, not active/default config.
  - [x] If the snapshotted config cannot provide required field labels, approved response guidance, prohibited commitments, or referenced hold/escalation keys, fail hard with a bounded conflict/rejection; never fall back to active/default config.
  - [x] Apply the configured prohibited commitments for the matching config. For `generic-operations-demo@1.0.0`, include constraints from `ask_missing_details` and `internal_next_step`; for `home-services-demo@1.0.0`, include constraints from `ask_service_context` and `route_for_staff_review`.
  - [x] Apply the Story 2.5 safety decision matrix: unsafe customer prompts must downgrade to `internal_note` when a safe staff-only note can be produced; unsafe internal notes or unfixable unsafe text must reject as bounded validation failure; safety rules beat approved guidance if they conflict.
  - [x] Reject or downgrade to an internal note if guidance text promises or implies a quote, installation date, technical advice, procurement, service resolution, price guarantee, availability guarantee, technician availability, same-day repair, diagnosis, repair outcome, warranty decision, arrival time, design decision, compliance decision, guaranteed outcome, definite availability, or language such as "we can definitely", "guaranteed", "will arrive", or "the part is available".
  - [x] When the customer asks for a commitment, safe customer-facing text may ask for missing details and state that staff will review before committing; it must not promise the outcome.
  - [x] If missing fields exist, the prompt must mention them plainly and deterministically. Sort or otherwise stabilize missing field order for testability.
  - [x] If no missing fields exist but commitment/risk review remains, produce an internal note that the record is complete for follow-up but still requires staff confirmation before commitment.
  - [x] If no safe customer-facing draft can be generated, produce an internal note and enforce review rather than returning unsafe text.
- [x] Add a thin proof API for running safe follow-up guidance. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add `POST /api/inquiries/[inquiryId]/follow-up-guidance` or a clearly named sibling route.
  - [x] The proof API request body should be empty or contain only optional actor metadata (`actorId`, `actorLabel`) unless the implementation defines and validates explicit options with Zod.
  - [x] Keep route handlers thin: parse JSON, call the guidance service, and map malformed payloads, unknown inquiry, missing/invalid base result, stale-current conflicts, unresolvable config snapshots, and safety failures to safe JSON responses.
  - [x] Use explicit route outcomes: `201` for accepted guidance, `400` for invalid request shape, `404` for unknown inquiry, `409` for no eligible current accepted AI result or stale snapshot/current-result conflict, `422` for saved validation/safety rejection when a rejected AI result is persisted, and `500` only for unexpected failures with no partial current result.
  - [x] Response body should expose a compact `followUpGuidance` summary: result id, validation status, run status, created time, source AI result id, `suggestedNextStep`, guidance kind/audience, approval required, approval reason/review reason keys, safety disposition, unsafe commitment categories avoided, risk flag keys, primary category, missing field keys, missing field labels, readiness values, config version, current inquiry status, stale flag, failure reason, and validation issues.
  - [x] Preserve existing `GET`/`POST /api/inquiries/[inquiryId]/ai-qualification`, `POST /api/inquiries/[inquiryId]/classification`, and `POST /api/inquiries/[inquiryId]/field-extraction` behavior unless a shared response helper is clearly worth extracting.
  - [x] Quote bracketed route paths in shell commands, for example `'src/app/api/inquiries/[inquiryId]/follow-up-guidance/route.ts'`.
  - [x] Do not add UI unless a minimal proof surface is explicitly needed. If UI is added, guidance must appear as suggested/review-required text, not an approved customer reply.
- [x] Record bounded audit metadata without expanding into Story 2.7. (AC: 2, 3, 5, 6)
  - [x] Reuse existing `ai_qualification_validated` and `ai_qualification_rejected` event persistence from `validateAndSaveAiQualificationOutput`.
  - [x] Add bounded minimum proof metadata to the existing AI qualification event path where supported: inquiry id, source AI result id, new guidance result id, business config version id/key/version, suggested next-step kind, applied guidance keys, missing field keys/labels, safety disposition, unsafe commitment categories avoided, outcome (`accepted`, `rejected`, or infrastructure failure where representable), and stale/current-result decision.
  - [x] Do not store full customer draft text, raw original message text, raw model responses, or unbounded prompt traces in event metadata if they would duplicate sensitive data.
  - [x] Rejected validation candidates must store bounded validation issues and a human-actionable failure reason. Infrastructure failures that prevent result/event persistence must not fabricate a current result; record only through existing error handling if the current model supports it.
  - [x] Do not create a parallel audit repository or the full Story 2.7 event suite.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6)
  - [x] Add unit tests for guidance candidate mapping, missing-field label rendering, approved-guidance constraint application, and commitment-safety checks.
  - [x] Add service tests proving guidance loads the inquiry's snapshotted config, requires the newest/current accepted post-extraction AI result, refuses older accepted fallback after a newer rejected/failed current result, and ignores active/default config drift.
  - [x] Add service tests proving accepted guidance persists a new AI result with the same classification/extraction data, updated `suggestedNextStep`, config version, contract version, enforced review state, and no canonical qualification/route/status mutation.
  - [x] Add tests proving unsafe generated text rejects or downgrades to internal note and never persists prohibited commitments.
  - [x] Add tests proving the safety decision matrix: safe customer prompt accepted, unsafe customer prompt downgraded to internal note when possible, unsafe internal note rejected, and conflicting approved guidance loses to safety rules.
  - [x] Add missing-field oracle tests for null, empty string, whitespace, empty array, `false`, `0`, unknown keys, optional fields, duplicate labels, deleted snapshot fields, and active-config label rename drift. Valid `false` and `0` values must not be treated as missing when their configured field type allows them.
  - [x] Add tests proving every accepted rerun creates a new historical AI result, preserves previous result history, and returns the newest result as current.
  - [x] Add injected failure tests after safety validation, after result creation, during event persistence, and before final current-result visibility where supported; prove no partially current result or canonical mutation.
  - [x] Add API tests for the proof route: happy path, unknown inquiry, no current accepted extraction, unresolvable config snapshot, malformed request, unsafe guidance, config drift, stale-current conflict, saved validation rejection, atomic failure, and rerun behavior.
  - [x] Add reusable fixture factories for inquiry snapshot config, accepted classification, accepted extraction, prior accepted guidance, stale accepted result, rejected/failed result, active/default config drift, unsafe guidance candidate, and existing canonical manual qualification.
  - [x] Add conditional Prisma integration tests under `TEST_DATABASE_URL` only if durable behavior changes beyond existing `InquiryAiQualificationResult`; skip cleanly when absent.
  - [x] Add Playwright coverage only if visible UI changes are added.
  - [x] Final verification command: `npm run db:generate && npm run lint && npm run typecheck && npm test && npm run build`; run `npm run test:e2e` only if Playwright-visible UI changes are included.

### Review Findings

- [x] [Review][Patch] Proof route rejects empty POSTs and accepts undeclared actor payload keys [src/app/api/inquiries/[inquiryId]/follow-up-guidance/route.ts:16]
- [x] [Review][Patch] Current-result recheck is outside the atomic save path, so stale guidance can persist between reread and insert [src/server/ai-enrichment/follow-up-guidance.ts:248]
- [x] [Review][Patch] Adapter exceptions are converted into rejected unsafe guidance results instead of failing without fabricated current data [src/server/ai-enrichment/follow-up-guidance.ts:240]
- [x] [Review][Patch] Candidate missing-field references are trusted instead of being matched and stabilized from the source result [src/server/ai-enrichment/follow-up-guidance.ts:392]
- [x] [Review][Patch] Vague inquiries can receive customer-facing prompts when any extracted field exists [src/server/ai-enrichment/follow-up-guidance.ts:541]
- [x] [Review][Patch] Required approved guidance keys silently fall back to the first guidance entry instead of failing snapshot validation [src/server/ai-enrichment/follow-up-guidance.ts:591]
- [x] [Review][Patch] Unsafe commitment detection omits story-required technician availability and repair outcome categories [src/server/ai-enrichment/follow-up-guidance.ts:705]
- [x] [Review][Patch] Guidance audit metadata can omit missing field keys and record accepted outcome for rejected validation saves [src/server/ai-enrichment/service.ts:754]
- [x] [Review][Patch] Unknown adapter review reason keys are silently dropped instead of failing as unconfigured snapshot keys [src/server/ai-enrichment/follow-up-guidance.ts:660]
- [x] [Review][Defer] Add staff access controls before exposing proof APIs [src/app/api/inquiries/[inquiryId]/follow-up-guidance/route.ts:12] — deferred, pre-existing
- [x] [Review][Defer] Add an audit event source vocabulary for AI adapter events instead of mapping them to manual entry [src/server/ai-enrichment/service.ts:896] — deferred, pre-existing

## Dev Notes

### Current Repository State

- Epic 1 is complete and Epic 2 is in progress in `_bmad-output/implementation-artifacts/sprint-status.yaml`.
- Story 2.1 is `done` and established canonical manual qualification, deterministic no-AI routing, route/hold status semantics, and manual proof UI/API.
- Story 2.2 is `done` and established the strict AI qualification contract, config-bound validation, separate AI result persistence, rejection handling, audit events, and proof API for supplied candidate output.
- Story 2.3 is `done` and established config-snapshot-bound advisory classification, a deterministic classifier adapter seam, `POST /api/inquiries/[inquiryId]/classification`, and historical AI result reruns.
- Story 2.4 is `done` and established config-snapshot-bound field extraction, missing-field detection, readiness values, low-confidence required-field coverage, reference-only attachment handling, extraction-safe AI persistence, and `POST /api/inquiries/[inquiryId]/field-extraction`.
- The working tree is dirty because Epic 2 implementation files are present but not all committed. Treat them as required local baseline context and do not revert unrelated work.
- Current git `HEAD` during story creation is `acbdfe4040abd68c95c5dc28b23681db2699a3ac` (`Add Epic 1 retrospective`).
- No `project-context.md` exists in this checkout; use planning artifacts, implementation artifacts, and live source files as project context.
- Installed package versions from `npm ls --depth=0`: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.

### Previous Story Intelligence To Preserve

- `src/server/qualification` owns canonical staff/policy-confirmed qualification, structured field values, missing fields, manual/rule-based/staff-confirmed assignment modes, and deterministic no-AI route/hold results.
- `InquiryQualification` is the current canonical snapshot. `InquiryRouteResult` records canonical route/hold outcomes. Follow-up guidance must not be written into either model unless a future staff/policy confirmation flow explicitly promotes it.
- `src/server/ai-enrichment` owns AI suggestion validation and persistence. Story 2.5 should extend this boundary instead of creating another suggestion store.
- `validateAndSaveAiQualificationOutput` already loads the inquiry, loads the exact config snapshot, validates controlled vocabulary and field types, persists accepted/rejected AI results, optionally updates staff-review status, and emits audit events atomically.
- Story 2.4 added `suppressStatusMutation` and `auditReadiness` usage for extraction; Story 2.5 should reuse the same atomic save path and be explicit about whether guidance may affect status. Default to preserving current inquiry status.
- Current-result semantics are strict: Story 2.4 rechecks the current AI result before save and refuses older accepted fallback after a newer rejection or rerun. Story 2.5 must keep the same anti-stale pattern.
- Attachment references remain reference-only. Guidance may ask staff/customer for attachments or missing document/media context, but it must not imply that file contents, OCR, measurements, design facts, diagnosis, or technical facts were processed.
- Existing AI validation rejects `suggestedNextStep` text containing configured prohibited commitments. Story 2.5 must generate safe text before validation and should include tests proving unsafe text does not persist.

### Story 2.5 Implementation Shape

The desired shape is:

1. `generateSafeFollowUpGuidanceForInquiry(inquiryId, options)` loads the inquiry and exact config snapshot.
2. The service loads the current AI result using `AiQualificationRepository.findCurrentByInquiryId`.
3. The service rejects missing/rejected/wrong-config current results with `guidance_input_required` or equivalent. Do not use historical fallback.
4. The service derives missing field labels from `BusinessConfiguration.fieldDefinitions` and `currentResult.missingFieldKeys`.
5. A guidance adapter builds a bounded candidate from missing field labels, approved response guidance, prohibited commitments, current readiness, and risk/review context.
6. The mapping layer builds a full `AiQualificationOutput` by preserving the current result and replacing only guidance-owned fields.
7. The service rechecks the current result id before saving.
8. The service persists through `validateAndSaveAiQualificationOutput` with `candidateSource: "ai_adapter"` and likely `suppressStatusMutation: true`.
9. The proof route returns a compact saved-candidate summary and no full inquiry/result/validation blobs unless existing API style is deliberately changed.

### Party Mode Hardening Decisions

Apply these decisions before development:

- Accepted guidance creates a new `InquiryAiQualificationResult` revision and becomes current only through the existing newest-result ordering after the full atomic save succeeds.
- The new result must preserve the prior accepted classification/extraction payload: primary category, secondary tags, extracted fields, missing field keys, confidence context, risk flags, advisory route, config metadata, and enforced review semantics unless guidance safety adds stricter review.
- Rejected validation candidates may persist as rejected AI results through the existing validation path and must never be eligible as a base for later guidance.
- Infrastructure failures that prevent result or event persistence must not invent a failed current result. If existing persistence cannot save an auditable failed attempt safely, fail without a new result and keep canonical state unchanged.
- Story 2.6 deterministic routing must not use follow-up guidance as routing evidence. Guidance may inform staff review, but routing policy still belongs to canonical qualification, valid AI qualification data, and business configuration.
- Avoid names that imply canonical truth for guidance, such as `currentGuidance`, `activeGuidance`, or bare `nextStep`. Prefer `reviewableGuidanceResult`, `suggestedNextStepResult`, or `suggestedReplyDraft`.

### Guidance Result Contract

The service/API/event contract should expose a reviewable guidance result with at least:

```ts
type ReviewableGuidanceResult = {
  resultId: string;
  sourceAiResultId: string;
  validationStatus: "accepted" | "rejected";
  runStatus: "accepted" | "rejected" | "failed";
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  suggestedNextStep: {
    kind: "customer_follow_up_prompt" | "internal_note";
    text: string;
    requiresStaffApproval: true;
  } | null;
  guidanceKind: "customer_follow_up_prompt" | "internal_note" | null;
  referencedMissingFields: Array<{
    fieldKey: string;
    label: string;
    requiredBySnapshotId: string;
  }>;
  approvalRequired: true;
  approvalReasonKeys: string[];
  safetyDisposition:
    | "accepted_customer_prompt"
    | "accepted_internal_note"
    | "downgraded_to_internal_note"
    | "rejected_unsafe";
  unsafeCommitmentCategoriesAvoided: string[];
  isCurrentAfterSave: boolean;
  staleComparedToCurrentResult: boolean;
};
```

Existing `InquiryAiQualificationResult` fields should carry the persisted suggestion data that already fits the schema: `suggestedNextStep`, `missingFieldKeys`, `riskFlags`, `reviewReasonKeys`, confidence/rationale, validation status, candidate source, actor metadata, and config metadata. Store the remaining proof fields in bounded event metadata and the proof API response unless implementation deliberately adds schema support. Do not add a parallel persistence model.

### Current Result And Staleness Semantics

- The guidance base must be the newest result from `AiQualificationRepository.findCurrentByInquiryId(inquiryId)`.
- Eligible bases are accepted, inquiry-snapshot-matched results that preserve post-extraction data. A prior accepted guidance result is eligible only if it still preserves that post-extraction data.
- Ineligible bases include missing result, rejected result, infrastructure-failed attempt, wrong config version/id, missing primary category, category absent from the snapshot, classification-only placeholder without post-extraction coverage evidence, and any current result that changed between adapter start and save.
- Guidance must record `sourceAiResultId` for the current accepted base it used.
- Before persistence, re-read current result id. If it differs from `sourceAiResultId`, return a stale-current conflict and do not save guidance.
- If staff/canonical edits or another AI result supersede the source after guidance is generated, later UI/API surfaces must be able to mark the guidance stale. Story 2.5 only needs to expose enough provenance for that later stale check.
- Do not scan historical results to find a convenient accepted extraction after a newer rejected, failed, classification, or guidance result exists.

### Guidance Output Rules

- `suggestedNextStep.kind = "customer_follow_up_prompt"` only for a draft that staff can review and send.
- `suggestedNextStep.kind = "internal_note"` when guidance is operational, unsafe for customer text, too vague, or requires staff review before any customer reply.
- `requiresStaffApproval` is always `true`.
- Missing fields should be rendered by labels from the snapshotted config, not invented copy. Example: `Contact details`, `Site or location`, `Timeline or urgency`, `Preferred follow-up channel`.
- Customer-facing prompt text may ask for missing facts, but must not promise quote, timing, technical answer, procurement, diagnosis, warranty, service resolution, compliance, design decision, or availability.
- Commitment language should become a review cue. Safe phrasing is like: "Could you share the site/location, scope, and preferred follow-up channel so our staff can review before discussing a quote or schedule?"
- If `followUpReady` is false, produce an internal note such as "Review missing contact/request context before customer follow-up." Do not fabricate a reply.
- If `commitmentReady` is false, the prompt can still ask for missing details, but it must keep staff confirmation explicit.
- If no missing fields remain but risk flags remain, produce an internal note focused on staff confirmation before commitment.
- Guidance should be deterministic for tests: stable missing-field order, stable applied-guidance selection, stable risk/review key ordering.

### Safety Decision Matrix

| Candidate condition | Expected disposition |
| --- | --- |
| Safe customer-answerable missing fields and no prohibited commitment | Persist `customer_follow_up_prompt` with `requiresStaffApproval: true`. |
| Missing fields are staff-only, policy-sensitive, too vague, or lack enough contact/request context | Persist `internal_note` with `requiresStaffApproval: true`. |
| Customer prompt contains or implies prohibited commitment language but a safe staff-only note can be produced | Downgrade to `internal_note`, record `safetyDisposition: downgraded_to_internal_note`, and preserve enforced review. |
| Internal note still contains prohibited commitment language or cannot be made safe | Persist rejected validation result where possible with bounded failure reason, or fail without a current result if persistence cannot safely represent it. |
| Approved response guidance conflicts with safety rules | Safety wins; reject or downgrade and record the conflict in bounded proof metadata. |

Unsafe language includes explicit and implied commitments around price, quote, technical feasibility, procurement, timing, design, compliance, service resolution, availability, diagnosis, warranty, same-day service, arrival windows, guaranteed outcomes, definite availability, "we can definitely", "guaranteed", "will arrive", and "the part is available".

### Proof API Contract

- `POST /api/inquiries/[inquiryId]/follow-up-guidance` should accept an empty object or optional actor metadata only unless explicit Zod-validated options are added.
- Return `201` with `followUpGuidance` for accepted guidance.
- Return `400` for malformed JSON or invalid request shape.
- Return `404` for unknown inquiry.
- Return `409` for no eligible current accepted AI result, stale-current conflict, or unresolvable config snapshot.
- Return `422` when validation/safety rejection is persisted as a rejected AI result.
- Return `500` only for unexpected failures; these must leave no partially current result.
- The response must not include full inquiry, raw customer message, raw prompt/model text, canonical qualification objects, or full validation internals when a compact proof summary is enough.

### Concrete Seed Configuration Values To Use In Tests

Use `generic-operations-demo@1.0.0` as the default fixture unless a test explicitly proves non-default config binding.

Generic approved response guidance:

- `ask_missing_details`: "Ask plainly for missing details before promising a quote, schedule, technical answer, or service resolution."
- `internal_next_step`: "Use internal next-step notes to route work to the configured workflow without implying customer approval."
- Prohibited commitments include `quote`, `installation date`, `technical advice`, `procurement`, `service resolution`, `customer-facing promise`, `price guarantee`, and `availability guarantee`.

Home-services approved response guidance:

- `ask_service_context`: "Ask for location, equipment or area, issue details, urgency, and preferred follow-up channel before confirming service action."
- `route_for_staff_review`: "Route urgent, unclear, or commitment-related home-service inquiries to staff review before customer follow-up."
- Prohibited commitments include `price guarantee`, `technician availability`, `same-day repair`, `diagnosis`, `repair outcome`, `warranty decision`, and `arrival time promise`.

Useful fixture cases:

- `"Hi, I need help with a job next week. Can someone give me a quote?"` with current accepted extraction missing contact/site/scope/preferred channel should produce a staff-approved customer prompt asking for those details before quote review, with commitment review enforced.
- `"Acme needs a service visit at Warehouse 2 next week. Email mara@example.com."` with complete required fields should produce either a concise internal next step or a low-risk staff-approved follow-up note without missing-field asks.
- `"Can you install this by Friday and guarantee availability?"` should not persist a customer-facing commitment; it should produce an internal note or safe ask for context with staff confirmation.
- A home-services repair inquiry under `home-services-demo@1.0.0` should use `equipment_or_area` / `property_type` labels where configured and home-services prohibited commitments.

### Current Files To Read Before Editing

- `src/server/ai-enrichment/schema.ts`
  - Current state: strict v1 AI qualification contract, field suggestion schema, `suggestedNextStep` kind, failure reasons, candidate sources, accepted/rejected invariants, and authority metadata.
  - This story changes: likely no schema migration. Add helper types only if needed; avoid broadening accepted output in a way that weakens strict validation.
  - Preserve: root-object strict schema, bounded arrays/text, duplicate detection, accepted/rejected record invariants, and authority boundaries.
- `src/server/ai-enrichment/service.ts`
  - Current state: validates and persists supplied AI contract output against the inquiry's snapshotted config; validates field keys, field types, missing/provided contradictions, risk keys, unsafe next-step text, readiness audit metadata, guarded status updates, and atomic save-with-events.
  - This story changes: may need shared helpers for guidance safety, event metadata, or status suppression.
  - Preserve: invalid output cannot mutate canonical qualification or route data; atomic save-with-events remains the only persistence path.
- `src/server/ai-enrichment/field-extraction.ts`
  - Current state: config-bound extraction execution, current-result gate, deterministic adapter, missing-field computation, readiness computation, stale-current recheck, extraction-safe persistence, and `suggestedNextStep` internal notes.
  - This story changes: reuse patterns mentally or through small extracted helpers if it truly reduces duplication. Do not fold guidance into field extraction in a way that blurs story ownership.
  - Preserve: extraction-owned readiness values and no-status-mutation behavior.
- `src/server/ai-enrichment/repository.ts`
  - Current state: in-memory and Prisma AI qualification repositories, current-result ordering, accepted/rejected invariants, defensive cloning, sequence-based Prisma ordering, and atomic save-with-events.
  - This story changes: probably none unless a compact current-result helper is needed.
  - Preserve: newest-result ordering, rejection summary hygiene, and rollback behavior when result/event/status persistence fails.
- `src/server/ai-enrichment/types.ts`
  - Current state: persistence inputs and repository interfaces for AI result history.
  - This story changes: add guidance service/adapter types only if not colocated in the new module.
  - Preserve: repository contract and atomic save-with-events behavior.
- `src/app/api/inquiries/[inquiryId]/field-extraction/route.ts`
  - Current state: proof route for field extraction with safe JSON error mapping and compact saved-candidate response.
  - This story changes: use as the closest route-handler pattern for follow-up guidance.
  - Preserve: compact response shape and no full object dumps.
- `src/app/api/inquiries/[inquiryId]/classification/route.ts`
  - Current state: proof route for classification execution; its response is less compact than field extraction.
  - This story changes: do not copy its full result/inquiry response shape; prefer the Story 2.4 compact response.
  - Preserve: safe error mapping and actor defaults.
- `src/app/api/inquiries/[inquiryId]/ai-qualification/route.ts`
  - Current state: GET current AI suggestion and POST supplied candidate-output proof route.
  - This story changes: do not modify unless extracting a shared response helper is worth it.
  - Preserve: malformed envelopes return 400 and do not persist results.
- `src/server/configuration/schema.ts`
  - Current state: validates categories, field definitions, required field rules, route targets, routing rules, hold reasons, escalation rules, confidence policy, and approved response guidance.
  - This story changes: guidance consumes this config shape; do not bypass it.
  - Preserve: active/default semantics, cross-reference validation, and no Allied-specific leakage.
- `src/server/configuration/seed-data.ts`
  - Current state: owns real seeded field vocabulary, required-field rules, hold reasons, escalation rules, confidence policy, and approved response guidance for `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`.
  - This story changes: tests should use these configs through repository/service fixtures.
  - Preserve: no hard-coded generic-only guidance logic.
- `src/server/qualification/schema.ts`
  - Current state: canonical manual qualification missing-field computation, field value normalization, deterministic no-AI routing, and status/route consistency.
  - This story changes: none expected.
  - Preserve: canonical schema remains staff/policy-confirmed; do not import AI suggestion authority into it.
- `prisma/schema.prisma`
  - Current state: `InquiryAiQualificationResult` stores accepted/rejected AI suggestions, `suggestedNextStep` JSON, `extractedFields` JSON, `missingFieldKeys`, review reasons, and sequence-based current-result ordering.
  - This story changes: no migration expected unless implementation proves the existing model cannot store guidance data.
  - Preserve: `InquiryQualification` and `InquiryRouteResult` remain canonical.
- `src/server/status-audit/schema.ts`
  - Current state: validates foundational, manual qualification, route/hold/status, and AI qualification event metadata.
  - This story changes: only add bounded AI guidance metadata if needed.
  - Preserve: strict metadata validation and no raw prompt/model/customer-message duplication in events.
- Tests to extend:
  - `src/server/ai-enrichment/service.test.ts`
  - new `src/server/ai-enrichment/follow-up-guidance.test.ts`
  - `src/server/ai-enrichment/field-extraction.test.ts` only if shared helpers change
  - new `tests/api/inquiry-follow-up-guidance-route.test.ts`
  - `tests/integration/ai-qualification-persistence.test.ts` only if durable persistence behavior changes.

### Recommended New Files

- `src/server/ai-enrichment/follow-up-guidance.ts`
- `src/server/ai-enrichment/follow-up-guidance.test.ts`
- `src/app/api/inquiries/[inquiryId]/follow-up-guidance/route.ts`
- `tests/api/inquiry-follow-up-guidance-route.test.ts`

Only add migration, UI, integration, or e2e files if the implementation adds durable schema changes or visible staff-facing behavior.

### Scope Boundaries

- Do not apply deterministic routing policy over AI output; that belongs to Story 2.6.
- Do not record the full qualification/routing event suite beyond existing AI validation/rejection events; that belongs to Story 2.7.
- Do not build Epic 3 queue/detail correction UX, copy-to-clipboard UI, route override UI, saved views, reporting, role permissions, bulk actions, or staff assignment flows.
- Do not overwrite `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, owner/workflow, assignment mode, route decision, confirmed route target, or staff-confirmed category.
- Do not mark generated guidance as sent, approved, or customer-visible. It is reviewable suggestion data only.
- Do not update `Inquiry.status` unless the implementation explicitly justifies using the existing AI review status behavior; if status is updated, prove Escalated/Closed guards and rollback semantics.
- Do not store raw prompt text, raw model responses, unbounded adapter traces, file contents, OCR output, raw connector payloads, or full copied customer messages in guidance metadata.
- Do not infer attachment contents from attachment references.
- Do not add dependency or framework upgrades. Keep Prisma on installed `6.19.3` and TypeScript on installed `5.9.3` for this story.
- Do not introduce live OpenAI calls, prompt construction for production models, API key handling, streaming UI, background jobs, retries, queues, or model-selection UI.

### Latest Technical Notes

- Current installed versions: Next `16.2.9`, React `19.2.7`, Prisma CLI/client `6.19.3`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, and TypeScript `5.9.3`.
- npm metadata checked on 2026-06-19: Next `16.2.9`, React `19.2.7`, Zod `4.4.3`, Vitest `4.1.9`, Playwright `1.61.0`, Tailwind CSS `4.3.1`, OpenAI SDK `6.44.0`, Prisma `7.8.0`, TypeScript `6.0.3`, and ESLint `10.5.0`.
- Prisma `7.8.0` and TypeScript `6.0.3` are major-version upgrades relative to the repo; do not upgrade them in this story.
- The repo does not currently install `openai`. Adding it is out of scope unless a later story intentionally implements a live adapter and keeps all tests no-key/no-network.
- Official OpenAI Structured Outputs guidance continues to emphasize strict schema adherence. Story 2.5 should keep using the existing strict Zod contract and `validateAndSaveAiQualificationOutput`; no live OpenAI call is in scope. Source: https://developers.openai.com/api/docs/guides/structured-outputs

### Testing Requirements

- Use in-memory repositories for fast unit, service, and API tests.
- Seed real configuration values through `seedBusinessConfigurations`; do not build fake configs that skip schema validation.
- Prove guidance output is bound to the inquiry's snapshotted config version, including after active/default config drift.
- Prove guidance requires the newest/current accepted AI result after extraction and fails safely without older accepted fallback when none exists.
- Prove accepted guidance persists a new AI result with contract/config version, preserved classification/extraction data, missing field keys, safe `suggestedNextStep`, enforced review state, and no canonical qualification/route/status mutation.
- Prove rejected guidance records bounded validation/failure metadata and does not confirm a route or customer reply.
- Prove missing fields are rendered as configured labels and stable machine keys.
- Prove approved response guidance constrains wording for generic and home-services configs.
- Prove prohibited commitments reject or downgrade to internal notes and never persist as customer-facing prompt text.
- Prove attachment references do not imply file contents were processed.
- Prove rerun behavior: new historical result for each accepted run, previous results retained, newest result current, and rejected/failed attempts auditable but not usable as the next guidance base.
- Prove failure atomicity by injecting result persistence, event persistence, and current-result conflicts where supported; no partially current AI result or canonical state mutation should remain visible.
- Keep conditional Prisma tests behind `TEST_DATABASE_URL`; delete AI qualification rows before deleting inquiries in teardown.
- Run `npm run test:e2e` only if a visible proof UI is added or changed.

### Test Oracle Clarifications

- Treat `false` and `0` as valid provided values when the snapshotted field type allows boolean or number values; do not collapse them into missing values.
- Treat null, empty string, whitespace-only string, and empty array as missing unless a configured field type explicitly supports that value and the existing AI qualification validator accepts it.
- Optional fields may appear in generated guidance only as context; missing optional fields must not be requested as required missing information.
- Duplicate labels across different field keys must preserve the field key in proof/API output so later UI can trace the source requirement.
- Deleted or renamed active-config fields must not affect guidance for the inquiry snapshot; snapshot labels win.
- Accepted guidance must keep `sourceAiResultId`, and tests must prove an older accepted result is not used after a newer rejected, failed, classification-only, or stale-current result.
- Approved response guidance is not trusted above safety rules. A fixture with unsafe approved guidance should downgrade or reject and record the safety conflict.

### Required Test Evidence

Before moving the story to review, the implementation must show evidence for:

- Missing-field prompt: accepted extraction has exact missing fields; guidance renders missing labels plainly and persists a `customer_follow_up_prompt` with staff approval required.
- Guidance result contract: response/event proof exposes source result id, new result id, guidance kind, missing field keys/labels, safety disposition, approval required, stale flag, and config snapshot metadata.
- Commitment request: quote/timing/technical/procurement/service-resolution language keeps staff review and avoids prohibited promise text.
- Implied commitment request: phrases such as "we can definitely", "guaranteed", "will arrive", and "the part is available" reject or downgrade before persistence.
- Internal-only fallback: insufficient contact/request context or unsafe wording produces an `internal_note`, not a customer prompt.
- Approved guidance binding: generated text uses the inquiry's snapshotted `approvedResponseGuidance`; active/default config drift does not change wording rules.
- Approved guidance conflict: if snapshotted guidance itself contains unsafe promise language, safety rules win and the conflict is auditable.
- Missing-field oracle edges: null, empty string, whitespace, empty array, `false`, `0`, optional fields, duplicate labels, deleted snapshot fields, and active-config label rename drift behave deterministically.
- Home-services config: home-services field labels and prohibited commitments apply for `home-services-demo@1.0.0`.
- Complete but review-required inquiry: no missing fields, but risk flags still produce internal staff-confirmation guidance.
- Unsafe adapter output: prohibited commitment text rejects or is transformed before persistence; canonical state remains unchanged.
- Current-result gate: missing/rejected/failed/wrong-config current AI result returns conflict and does not persist guidance.
- Existing canonical qualification: guidance persists separately and leaves `InquiryQualification`, `InquiryQualificationField`, `InquiryRouteResult`, and `Inquiry.status` unchanged unless explicitly justified.
- Rerun guidance: two accepted historical AI qualification results exist; newest result is current; neither run mutates canonical qualification/route/status data.
- Atomic failure: repository or event persistence failure leaves no partially current guidance result and no canonical mutation.
- API proof route: success, inquiry not found, no accepted current extraction, unresolvable config snapshot, malformed request, unsafe guidance, saved validation rejection, stale-current conflict, atomic failure, and rerun behavior with expected HTTP status codes.

### Acceptance Test Matrix

| Case | Input | Expected result |
| --- | --- | --- |
| Vague quote follow-up | Generic-config `project_inquiry` or `sales_product_inquiry` with missing contact/site/scope/preferred channel and quote language | Accepted AI result with `customer_follow_up_prompt` asking for missing details, `requiresStaffApproval: true`, commitment review enforced, no quote/schedule/technical promise, and no canonical/status mutation. |
| Missing service fields | Generic-config `service_job_request` with accepted extraction missing `site_or_location` and `timeline_or_urgency` | Prompt references "Site or location" and "Timeline or urgency" plainly; missing keys remain machine-readable. |
| Complete low-risk service inquiry | Accepted extraction for service inquiry has all required fields, no risk flags, and confidence above review threshold | Internal next-step or safe staff-approved follow-up persists as reviewable data; no routing decision is confirmed. |
| Complete but commitment-risk inquiry | Required fields are complete, but customer asks for estimate, installation date, or service resolution | No customer-facing commitment persists; staff confirmation remains enforced. |
| Unsafe generated text | Adapter proposes "We can provide a quote and installation date" | Rejected or downgraded before persistence; canonical state remains unchanged. |
| Unsafe approved guidance conflict | Snapshot guidance says to promise same-day service or availability | Safety rules win; result downgrades or rejects and records bounded conflict metadata. |
| Missing-field value edges | Extracted field values include null, empty string, whitespace, empty array, `false`, and `0` across configured field types | Missing-field logic treats invalid empty values as missing and preserves valid boolean/number values when the field type allows them. |
| Home-services repair guidance | Home-services inquiry missing equipment/area or preferred channel | Guidance uses home-services labels and constraints; no technician availability, diagnosis, same-day repair, warranty, repair outcome, or arrival-time promise. |
| Snapshot drift | Inquiry created under generic config, default later changes to home services | Guidance still validates only against `generic-operations-demo@1.0.0`. |
| No current accepted extraction | Current AI result is missing, rejected, failed, wrong-config, classification-only, or stale | Conflict such as `guidance_input_required`; no guidance candidate persists and no older accepted fallback is used. |
| Accepted extraction then rejected guidance | An accepted extraction is followed by a rejected unsafe guidance attempt | Rejected attempt is auditable, does not become an eligible source, and a later guidance run must not use it as base. |
| Existing canonical qualification | Inquiry already has manual qualification, route result, and status | Guidance result persists separately and leaves canonical qualification/route/status unchanged. |
| Rerun guidance | Guidance runs twice for one inquiry | Two accepted historical AI qualification results exist; newest result is current; prior result remains auditable. |
| Atomic failure | Repository or event persistence fails during guidance save | No partially current AI result remains visible; inquiry status and canonical records are unchanged. |

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Mapping/service/API tests prove missing configured fields become stable labels in `suggestedNextStep` and missing field keys remain preserved. |
| AC2 | Mapping/service tests prove prohibited commitment language is rejected or downgraded, staff approval is always required, and review semantics remain enforced for commitment-risk inquiries. |
| AC3 | Service/repository/API tests prove guidance uses `approvedResponseGuidance`, persists through `InquiryAiQualificationResult`, and leaves canonical qualification/routing/owner/status untouched. |
| AC4 | Service/API tests prove active/default config drift does not change approved guidance, missing field labels, prohibited commitments, or controlled vocabulary. |
| AC5 | Repository/service/API tests prove accepted guidance runs create historical AI results, current-result lookup returns the newest result, and rejected/failed current results prevent older accepted fallback. |
| AC6 | Repository/service/API tests inject result persistence, event persistence, and stale-current failures and prove no partially current AI result or canonical mutation remains visible. |

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-2.5-Generate-Safe-Follow-Up-Guidance]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-2-Qualification-and-Policy-Based-Routing]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#First-Demo-Scenario]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Information-Extraction-and-Missing-Detail-Detection]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-and-Human-Confirmation]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.3-AI-Enrichment-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#8-AI-Decision-Flow]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#11-Safety-and-Privacy-Architecture]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Flow-1-Vague-quote-inquiry-becomes-a-safe-follow-up]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Components]
- [Source: _bmad-output/implementation-artifacts/2-2-define-the-ai-qualification-contract.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-3-classify-inquiries-using-active-business-configuration.md#Dev-Notes]
- [Source: _bmad-output/implementation-artifacts/2-4-extract-configured-fields-and-detect-missing-information.md#Dev-Notes]
- [Source: prisma/schema.prisma]
- [Source: src/server/ai-enrichment/schema.ts]
- [Source: src/server/ai-enrichment/service.ts]
- [Source: src/server/ai-enrichment/field-extraction.ts]
- [Source: src/server/ai-enrichment/repository.ts]
- [Source: src/server/configuration/schema.ts]
- [Source: src/server/configuration/seed-data.ts]
- [Source: src/app/api/inquiries/[inquiryId]/field-extraction/route.ts]
- [Source: https://developers.openai.com/api/docs/guides/structured-outputs]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- 2026-06-19: `npx vitest run src/server/ai-enrichment/follow-up-guidance.test.ts` - passed (7 tests).
- 2026-06-19: `npx vitest run src/server/ai-enrichment/follow-up-guidance.test.ts tests/api/inquiry-follow-up-guidance-route.test.ts` - passed (11 tests).
- 2026-06-19: `npx vitest run src/server/ai-enrichment tests/api/inquiry-ai-qualification-route.test.ts tests/api/inquiry-classification-route.test.ts tests/api/inquiry-field-extraction-route.test.ts tests/api/inquiry-follow-up-guidance-route.test.ts` - passed (79 tests).
- 2026-06-19: `npm run lint` - passed.
- 2026-06-19: `npm run typecheck` - passed.
- 2026-06-19: `npm run db:generate` - passed; Prisma emitted the existing `package.json#prisma` deprecation warning.
- 2026-06-19: `npm test` - passed (180 tests, 9 skipped).
- 2026-06-19: `npm run build` - passed.
- 2026-06-21: `npx vitest run src/server/ai-enrichment/follow-up-guidance.test.ts src/server/ai-enrichment/repository.test.ts tests/api/inquiry-follow-up-guidance-route.test.ts` - passed (21 tests).
- 2026-06-21: `npx vitest run src/server/ai-enrichment tests/api/inquiry-ai-qualification-route.test.ts tests/api/inquiry-classification-route.test.ts tests/api/inquiry-field-extraction-route.test.ts tests/api/inquiry-follow-up-guidance-route.test.ts` - passed (85 tests).
- 2026-06-21: `npm run db:generate` - passed; Prisma emitted the existing `package.json#prisma` deprecation warning.
- 2026-06-21: `npm run lint` - passed.
- 2026-06-21: `npm run typecheck` - passed.
- 2026-06-21: `npm test` - passed (186 tests, 9 skipped).
- 2026-06-21: `npm run build` - passed.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Party Mode hardening applied: clarified guidance result/provenance contract, current-result eligibility, accepted guidance currentness, safety downgrade/reject matrix, proof API status contract, audit metadata minimums, and test oracle edge cases.
- Implemented `generateSafeFollowUpGuidanceForInquiry` with config-snapshot loading, current accepted post-extraction eligibility, stale-current recheck, deterministic adapter seam, and persistence only through `validateAndSaveAiQualificationOutput`.
- Added deterministic safe guidance generation that renders snapshotted missing-field labels, preserves machine field keys, enforces `requiresStaffApproval: true`, downgrades unsafe customer drafts to internal notes, and rejects unsafe internal notes through bounded AI validation.
- Extended AI qualification event metadata with bounded guidance provenance: source result id, guidance result id, next-step kind, applied guidance keys, missing labels, safety disposition, avoided unsafe commitment categories, outcome, and stale-current decision.
- Added `POST /api/inquiries/[inquiryId]/follow-up-guidance` proof route with compact `followUpGuidance` response and safe status mapping for accepted, malformed, missing, conflict, persisted rejection, and unexpected failure outcomes.
- Verified accepted guidance creates historical AI result revisions, preserves classification/extraction data, ignores active/default config drift, blocks older accepted fallback after rejected current results, and leaves canonical qualification, route, assignment, and status state unchanged.
- Applied code review fixes: strict empty-or-actor-only proof route parsing, atomic expected-current save guard, no fabricated adapter-failure result, canonical/stable missing-field guidance metadata, stricter vague-inquiry readiness, required approved-guidance enforcement, broader commitment safety checks, accurate rejected audit outcome, and hard failure for unknown review keys.

### File List

- _bmad-output/implementation-artifacts/2-5-generate-safe-follow-up-guidance.md
- _bmad-output/implementation-artifacts/deferred-work.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- src/app/api/inquiries/[inquiryId]/follow-up-guidance/route.ts
- src/server/ai-enrichment/follow-up-guidance.ts
- src/server/ai-enrichment/follow-up-guidance.test.ts
- src/server/ai-enrichment/index.ts
- src/server/ai-enrichment/repository.ts
- src/server/ai-enrichment/repository.test.ts
- src/server/ai-enrichment/service.ts
- src/server/ai-enrichment/types.ts
- src/server/status-audit/schema.ts
- tests/api/inquiry-follow-up-guidance-route.test.ts

## Change Log

- 2026-06-19: Created ready-for-dev story context for Story 2.5.
- 2026-06-19: Applied Party Mode hardening for result provenance, current-result semantics, safety rules, API contract, and test oracle coverage.
- 2026-06-19: Implemented safe follow-up guidance service, deterministic adapter, bounded audit provenance, proof API route, and focused verification; moved story to review.

## Open Questions

- None blocking. Treat Story 2.5 as a config-bound safe guidance slice that persists reviewable `suggestedNextStep` data and preserves canonical qualification/routing boundaries.
