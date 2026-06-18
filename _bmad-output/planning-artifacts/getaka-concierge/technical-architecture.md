---
title: Getaka Concierge Technical Architecture
status: draft
created: 2026-06-03
updated: 2026-06-15
source: prd.md
workflow: bmad-create-architecture
---

# Getaka Concierge Technical Architecture

## 1. Architecture Summary

Getaka Concierge MVP should be implemented as a lightweight staff-facing web application backed by a modular API and relational database. The system captures customer inquiries for service, sales, support, appointment, and project-based businesses, converts messages into structured inquiry records, uses AI to classify and extract useful details based on the active business configuration, recommends or assigns a route based on confidence and risk, and tracks status until the next step is clear.

The architecture should prioritize clarity, auditability, configurable business rules, conditional human review, and fast demo validation over full channel automation. The core model is: high-confidence, low-risk inquiries can move through routing with minimal staff intervention; uncertain, incomplete, high-risk, or commitment-related inquiries require staff review.

## 2. Architectural Goals

- Support the generic Getaka Concierge MVP workflow from inquiry capture to routed next step.
- Keep message capture, AI enrichment, routing, exception review, status tracking, and reporting separated in code.
- Make AI outputs visible, schema-bound, correctable, and auditable.
- Require staff confirmation for uncertain, incomplete, high-risk, or commitment-related inquiries.
- Avoid autonomous customer-facing commitments about quotation, design, procurement, installation timing, compliance, or service resolution.
- Support seeded business configuration for categories, required fields, routing rules, and escalation rules.
- Preserve a path to future channel connectors without overbuilding multi-channel integration in the first demo.

## 3. Recommended MVP System Shape

### Application Surfaces

- Staff workspace: intake queue, inquiry detail, correction controls, status updates, assignment, exception review, and simple reporting.
- Demo intake surface: simulated inbox or manual message entry for sample inquiries from one or more demo business configurations.
- Configuration surface or seed file: business categories, required fields, routing rules, escalation rules, confidence policy, and approved response guidance.

### Backend Modules

For MVP speed, these can live in one backend application as separate modules:

- Channel adapter / demo intake module
- Inquiry service
- AI enrichment service
- Routing and exception service
- Status and audit service
- Reporting service
- Configuration service

## 4. Logical Component Diagram

```text
Customer Message / Demo Input
        |
        v
Channel Adapter / Demo Intake
        |
        v
Inquiry Service
        |
        v
AI Enrichment Service
  - classification
  - field extraction
  - missing fields
  - confidence
        |
        v
Routing + Exception Service
        |
        +--> High confidence / low risk --> Assigned workflow
        |
        +--> Missing info / low confidence / commitment --> Staff review
        |
        v
Relational Database
  - inquiries
  - extracted fields
  - route results
  - status events
  - staff corrections
        |
        +--> Staff Workspace
        |
        +--> Reporting Service
```

## 5. Core Components

### 5.1 Channel Adapter / Demo Intake

The MVP should start with a simulated inbox or manual message-entry interface. Facebook Messenger may be an early real connector because it is commonly used by Philippine businesses for customer inquiries, but the first production channel should be verified against the chosen demo business and its actual inquiry flow before implementation.

Responsibilities:

- Accept sample customer inquiries from the selected demo business configuration.
- Store channel metadata such as source, sender, timestamp, and attachment references if available.
- Normalize messages into a common `InboundMessage` format.
- Pass normalized messages to the inquiry service.

Future adapters can map Messenger, Viber, email, website forms, web chat, and phone-call notes into the same format.

### 5.2 Inquiry Service

Responsibilities:

- Create one durable `Inquiry` record for each captured message.
- Prevent duplicate records when the same message is processed more than once.
- Store the original message and normalized message.
- Set initial status to `New`.
- Trigger AI enrichment.

### 5.3 AI Enrichment Service

Responsibilities:

- Classify inquiry type.
- Add secondary tags when an inquiry spans multiple categories.
- Extract known fields.
- Identify missing fields using the active business configuration.
- Produce confidence indicators and rationale.
- Suggest next step, follow-up prompt, or internal note.
- Flag human-review conditions.

AI output must be schema-bound and validated before persistence. Invalid AI output should not update the inquiry record as trusted data.

### 5.4 Routing and Exception Service

Responsibilities:

- Recommend or assign route, owner, or workflow based on category, confidence, urgency, risk, and missing information.
- Auto-route high-confidence, low-risk inquiries when route rules are configured.
- Route incomplete, low-confidence, high-risk, or commitment-related inquiries to staff review.
- Prevent autonomous commitments for quotation, technical advice, procurement, installation dates, or service resolution.
- Allow staff to confirm or adjust category, fields, route, owner, next step, and status when review is required or when staff corrects the system.
- Record staff corrections for audit and later improvement.

### 5.5 Status and Audit Service

Responsibilities:

- Manage the inquiry status model: `New`, `Needs Info`, `Ready for Review`, `Assigned`, `In Progress`, `Escalated`, and `Closed`.
- Persist status changes as events.
- Persist staff corrections.
- Preserve enough history to explain what the AI suggested, what the system routed, what staff changed, and what happened next.

### 5.6 Reporting Service

Responsibilities:

- Report inquiry volume by period.
- Report category mix.
- Report incomplete inquiries and missing-information patterns.
- Report routed owner or workflow counts.
- Report unresolved or aging inquiries.
- Report staff correction or override counts.

### 5.7 Configuration Service

Responsibilities:

- Store business-specific inquiry categories.
- Store required fields by category.
- Store routing rules.
- Store escalation and exception rules.
- Store confidence policy.
- Store approved response guidance or suggested prompt templates.
- Keep business-specific configuration separate from the reusable Getaka Concierge product model.

Configuration may be seeded in code or stored in the database for the first demo. A full self-service admin system is not required unless needed for validation.

## 6. Domain Model

### Inquiry

- id
- source_channel
- sender_identifier
- sender_name
- original_message
- normalized_message
- received_at
- primary_category
- secondary_tags
- confidence
- confidence_rationale
- recommended_route_id
- assigned_route_id
- owner_id
- status
- human_review_required
- human_review_reason
- suggested_next_step
- created_at
- updated_at

### InquiryField

- id
- inquiry_id
- field_name
- field_value
- is_required
- is_missing
- confidence
- source
- created_at
- updated_at

### RouteResult

- id
- inquiry_id
- recommended_workflow
- assigned_workflow
- recommended_owner_id
- assigned_owner_id
- reason
- confidence
- assignment_mode
- created_at

`assignment_mode` should distinguish AI recommendation, rule-based auto-route, and staff-confirmed assignment.

### StaffCorrection

- id
- inquiry_id
- corrected_by
- correction_type
- previous_value
- new_value
- note
- created_at

### StatusEvent

- id
- inquiry_id
- from_status
- to_status
- actor_type
- actor_id
- note
- created_at

### BusinessConfig

- id
- business_name
- inquiry_categories
- required_field_rules
- routing_rules
- escalation_rules
- confidence_policy
- approved_response_guidance
- created_at
- updated_at

### AttachmentReference

- id
- inquiry_id
- attachment_type
- filename_or_label
- storage_url_or_external_url
- notes
- created_at

Attachment storage is optional for MVP. If files are not stored, the system should at least capture whether the customer referenced photos, screenshots, forms, drawings, site details, equipment lists, or other documents.

## 7. Inquiry Lifecycle

```text
New
 |
 v
AI enrichment
 |
 +--> Assigned
 |      - high confidence
 |      - low risk
 |      - route rule is configured
 |
 +--> Needs Info
 |      - required fields missing
 |      - suggested follow-up prompt available
 |
 +--> Ready for Review
 |      - route or next step needs staff confirmation
 |
 +--> Escalated
        - low confidence, urgent, technical, commercial, sensitive, or commitment-related

After staff action:

Needs Info -> Ready for Review, Assigned, or Closed
Ready for Review -> Assigned -> In Progress -> Closed
Escalated -> Assigned, In Progress, or Closed
```

The system may route high-confidence, low-risk inquiries automatically. Staff review is required only for uncertainty, missing information, risk, or commitments, and staff can correct routed inquiries later.

## 8. AI Decision Flow

1. Receive normalized message.
2. Load the active business configuration.
3. Build a constrained prompt with allowed categories, required output schema, and safety rules.
4. Request structured AI output:
   - primary category
   - secondary tags
   - extracted fields
   - missing fields
   - confidence
   - rationale
   - recommended route
   - human-review flag
   - suggested next step or follow-up prompt
5. Validate output against schema.
6. Apply deterministic escalation and missing-field checks.
7. Persist AI result as reviewable data.
8. If confidence is high, risk is low, no required fields are missing, and route rules are configured, assign to the route.
9. Otherwise set status to `Needs Info`, `Ready for Review`, or `Escalated`.
10. Display result to staff for visibility, confirmation when required, or correction.

## 9. Initial Routing Rules

The first routing map should be configurable. A generic seeded demo can start with these workflow targets:

- Sales or product inquiry -> sales intake workflow.
- Appointment or booking inquiry -> scheduling or front-desk workflow.
- Service or job request -> service operations or dispatch workflow.
- Project inquiry -> project or account intake workflow.
- Support or existing-customer inquiry -> support or operations workflow.
- General inquiry -> general intake workflow.
- Human escalation -> staff review workflow.

The architecture should model route targets as configurable workflows or queues, not hard-coded UI labels.

## 10. Staff Workspace Requirements

The staff workspace should support:

- Intake queue for scanning captured, assigned, incomplete, and escalated inquiries.
- Inquiry detail for original message, AI summary, extracted fields, missing fields, confidence, route result, suggested next step, status, and activity history.
- Exception review for inquiries that are uncertain, incomplete, high-risk, or commitment-related.
- Correction controls for category, secondary tags, extracted fields, route, owner, next step, and status.
- Activity history for AI outputs, rule-based routing, staff corrections, status changes, and assignment changes.
- Simple reporting for volume, categories, incomplete inquiries, unresolved or aging items, routed workflow counts, and correction counts.

The architecture should support these capabilities without requiring a full CRM or project management workflow.

## 11. Safety and Privacy Architecture

- Treat customer, contact, site, document, and project information as sensitive.
- Store only information needed for intake, routing, follow-up, and reporting.
- Keep AI classification, extraction, route recommendation, auto-route result, and staff correction history auditable.
- Require human confirmation before customer-facing commitments.
- Escalate low-confidence, technical, commercial, urgent, unusual, sensitive, or commitment-related inquiries.
- Avoid autonomous quotation, procurement, technical advice, design decisions, compliance decisions, installation timing promises, or service-resolution promises.
- Use seeded demo data or clearly separated pilot data for validation.

## 12. Recommended MVP Technology Stack

The source documents did not originally mandate a specific technology stack. For implementation consistency, the recommended MVP stack is:

| Layer | Technology choice |
| --- | --- |
| Language | TypeScript |
| Application framework | Next.js App Router with React |
| Backend/API | Next.js Route Handlers and Server Actions, organized behind explicit service modules |
| UI system | Tailwind CSS, shadcn/ui, Radix primitives, and lucide-react icons |
| Database | PostgreSQL |
| ORM and migrations | Prisma ORM |
| Runtime validation | Zod for API payloads, AI output contracts, and status-transition guards |
| AI integration | OpenAI Responses API with Structured Outputs and strict JSON schemas |
| Authentication | Auth.js with credentials or magic-link login for the demo; stronger role-based auth later |
| Testing | Vitest for unit and contract tests; Playwright for staff workflow and UI tests |
| Deployment | Vercel for the app; Neon Postgres or Supabase Postgres for the database |
| Background processing | None for MVP; add BullMQ plus Redis only if AI latency becomes disruptive |
| File handling | Store attachment references or document-presence notes first; add S3 or Supabase Storage only if validation requires file uploads |

The implementation should use one deployable Next.js application for the first MVP, while preserving modular backend boundaries in `src/server/*` or an equivalent service-layer structure:

- `channel-intake` for manual, simulated, and future channel adapter inputs.
- `inquiries` for inquiry creation, duplicate prevention, and canonical inquiry records.
- `ai-enrichment` for schema-bound AI classification, extraction, missing-field detection, confidence, rationale, and suggested next steps.
- `routing` for deterministic route and hold policy.
- `status-audit` for state transitions, events, corrections, and assignment history.
- `reporting` for operational metrics.
- `configuration` for seeded business configurations, categories, required fields, route targets, escalation rules, confidence policy, and approved guidance.

Use synchronous processing for the first demo. Introduce a queue only when measured AI latency or retry needs make the synchronous path disruptive.

The architecture should stay boring. The product value is the operational workflow, not complex infrastructure.

## 13. Architecture Decisions

### AD-001: Start with demo intake; verify the first real connector per business

Decision: The MVP should use simulated inbox or manual message entry for demo validation. Facebook Messenger may be an early real connector for Philippine businesses, but the first real connector must be verified against the chosen demo business before implementation.

Reason: The riskiest assumption is workflow value, not channel integration. Messenger is plausible in the Philippine market, but channel selection should come from the actual inquiry flow of the first configured business.

### AD-002: Use Getaka Concierge as the lightweight inquiry log for MVP

Decision: The MVP should store inquiry records, statuses, corrections, and reports internally.

Reason: This avoids early dependency on CRM, spreadsheet, or external project tracker integrations. Export or sync can be added later if needed.

### AD-003: Require humans only for exceptions and commitments

Decision: High-confidence, low-risk inquiries may be routed by the system. Staff confirmation is required for uncertain, incomplete, high-risk, or commitment-related inquiries.

Reason: Target businesses can have varied workflows, but staff should not need to approve every safe routing decision. Human attention should focus where judgment or accountability is needed.

### AD-004: Make AI output schema-bound and reviewable

Decision: AI enrichment must return validated structured output and preserve confidence/rationale metadata.

Reason: Routing, reporting, auditability, and staff trust depend on consistent and correctable records.

### AD-005: Model routing targets as configurable workflows

Decision: Route targets should be stored as configurable workflows or queues.

Reason: Routing owners vary by business, and future segments will need different routing maps without changing core code.

### AD-006: Store attachment references before full file handling

Decision: The MVP should capture attachment references or document-presence notes first. Full file storage can be added if validation requires it.

Reason: Photos, documents, screenshots, drawings, and other attachments can matter, but file storage adds scope and security obligations.

### AD-007: Use a single TypeScript Next.js application for the MVP

Decision: The MVP should be implemented as one TypeScript Next.js application using App Router, Route Handlers, Server Actions, PostgreSQL, Prisma, Zod, OpenAI Structured Outputs, Auth.js, Tailwind CSS, shadcn/ui, Vitest, and Playwright.

Reason: This stack satisfies the staff-facing UI, modular API, relational persistence, schema-bound AI output, simple auth, and fast demo deployment needs without adding a separate backend service before it is justified.

## 14. Implementation Readiness Checklist

Before story breakdown, the team should lock these implementation inputs:

- MVP channel decision: simulated/manual intake for demo; verify the first real connector for the chosen demo business.
- Demo business configuration: final inquiry categories, required fields by category, route targets, and escalation rules.
- Project scaffold: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Prisma, PostgreSQL, Zod, Auth.js, Vitest, and Playwright.
- MVP interaction contract: intake payload, AI output schema, route result shape, correction fields, and status transition rules.
- Confidence policy: threshold or rule set for `Assigned`, `Ready for Review`, `Needs Info`, and `Escalated`.
- Staff correction model: which AI-generated or route-generated values staff can edit and how corrections are stored.
- Attachment policy: reference-only, external links, or file storage.
- Authentication model: credentials or magic-link staff login for the demo, with role-based access deferred unless pilot validation requires it.
- Reply drafting scope: internal next-step suggestions only, or customer reply drafts requiring staff approval.
- Retention and audit expectations for inquiries, AI outputs, route results, corrections, status events, and attachments.

## 15. Quality and Verification Plan

The architecture should be validated with a small but realistic fixture set across the selected demo business configuration and at least a few generic service, sales, support, appointment, and project scenarios.

### Golden Inquiry Corpus

Create a reusable set of sample inquiries covering:

- Sales or product inquiries.
- Appointment or booking requests.
- Service or job requests.
- Project or scoped-work requests.
- Support, follow-up, repair, maintenance, warranty, or existing-customer requests.
- Pricing or quotation requests.
- Ambiguous messages spanning multiple categories.
- Messages with missing required fields.
- Urgent or sensitive customer messages.
- Informal, incomplete, or multilingual messages if they reflect expected customer behavior.

### AI Output Contract Tests

Test that:

- Invalid AI output schema is rejected.
- Unknown categories route to human review.
- Low confidence routes to `Escalated` or staff review.
- Missing required fields are consistently flagged.
- Prohibited commitments are not generated as autonomous responses.
- Staff corrections are stored separately from AI suggestions.

### Lifecycle Transition Tests

Test allowed and blocked state transitions, including:

- `New` should not become `Assigned` without AI enrichment.
- `Needs Info` should not become `Assigned` without staff confirmation or required-field resolution.
- `Escalated` should not be auto-routed as confirmed.
- `Closed` should preserve prior status and correction history.

### Audit and Accountability Checks

Test that every AI recommendation, route result, staff correction, route change, owner change, and status event is traceable. The system should be able to explain what the AI suggested, what the system routed, what staff changed, and when the change happened.

### Attachment Handling Checks

If the MVP only stores attachment references, tests should verify that the system does not imply file contents were processed. If file storage is added, tests should cover metadata, access control, retention, and deletion behavior.

## 16. Open Technical Questions

- Which business configuration should be used for the first demo, and should the fixture set include secondary segment examples?
- Which real intake channel should replace or supplement simulated intake first for the chosen demo business?
- What exact routing owners or workflows should the chosen demo business use?
- What confidence threshold should force human escalation or staff review?
- Should Getaka Concierge draft customer replies, or only suggest internal next steps?
- If customer replies are drafted, what approval and audit workflow is required?
- Does MVP validation require storing uploaded files, or is attachment reference tracking enough?
- What authentication model is needed for demo users?
- What data retention period is appropriate for inquiry and attachment data?

## 17. Implementation Notes for Future Agents

- Do not build a full CRM, quotation system, helpdesk replacement, domain-specific expert tool, or project management system.
- Keep business-specific configuration separate from reusable Getaka Concierge code.
- Preserve all AI outputs as reviewable data.
- Auto-route only high-confidence, low-risk inquiries where route rules are configured.
- Require staff review for uncertainty, missing information, high-risk cases, and commitments.
- Make correction and audit history first-class, not an afterthought.
- Prefer explicit status transitions over implicit state inferred from fields.
- Keep channel adapters replaceable so the first real integration can be added without rewriting inquiry processing.
