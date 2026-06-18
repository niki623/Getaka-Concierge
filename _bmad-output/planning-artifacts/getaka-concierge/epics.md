---
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
  - step-03-tighten-mvp-scope
inputDocuments:
  - "_bmad-output/planning-artifacts/getaka-concierge/prd.md"
  - "_bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md"
---

# Getaka Concierge - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for Getaka Concierge, decomposing the requirements from the PRD, UX Design if it exists, and Architecture requirements into implementable stories.

Scope correction: Getaka Concierge should be built as a generic inquiry intake and coordination product. Allied Metals should be treated as a seeded demo configuration or first wedge example, not as the only business model the product can support.

Cross-epic invariant: Every inquiry moves through the same spine: captured, logged, qualified, routed or held, updated, and audited. In this document, "qualified" means the inquiry has been structured enough for the next operational step: category identified, known details extracted, missing details flagged, confidence/risk assessed, and route or hold decision made.

Primary MVP user group: The first live staff users are concierge operations staff acting as inquiry coordinators. They monitor the queue, review Messenger inquiries, correct qualification or routing output, assign or reassign owners, resolve held items, and keep inquiry status current. Operations leads use reporting and configuration oversight, but the first daily workflow should be optimized for the inquiry coordinator.

## First MVP Slice

The first implementation pass should prove the smallest useful operational loop before expanding into the full configurable platform.

The MVP slice is:

1. Seed one generic demo business configuration with explicit versioning.
2. Capture a Messenger inquiry into a durable log, with manual or simulated entry available for demo and test fallback.
3. Normalize the message into a reusable `InboundMessage` shape.
4. Prevent deterministic duplicates and flag fuzzy duplicates as duplicate candidates or holds.
5. Implement the canonical inquiry state machine and audit events.
6. Show an inquiry coordinator queue.
7. Support manual or deterministic qualification and routing baseline before AI.
8. Add schema-bound AI qualification as advisory output.
9. Apply deterministic routing policy over trusted qualification data and business configuration.
10. Show inquiry detail with current canonical values, AI suggestions, route result, status, and activity history.
11. Let inquiry coordinators resolve held inquiries with validated status transitions.
12. Show basic operational reporting: volume, routed count, held count by reason, unresolved or aging inquiries, and correction or override count.

Deferred from the first implementation pass: production channel connectors, self-service configuration admin, full attachment storage or parsing, advanced trend analytics, response-speed improvement claims, automated learning from staff corrections, and multi-segment configuration management UI.

## Requirements Inventory

### Functional Requirements

FR-001: The system shall create an inquiry record from each captured customer message.

FR-002: Each inquiry record shall store at least sender name or identifier, channel, message content, timestamp, source, and processing status.

FR-003: The MVP shall support Messenger as the first intake channel, with simulated inbox or manually entered sample messages available for demo validation and testing.

FR-004: The system should be designed so future channel connectors can be added for Messenger, Viber, email, website forms, web chat, and phone-call notes.

FR-005: The system shall prevent duplicate inquiry records when the same message is processed more than once.

FR-006: The system shall classify each inquiry into one primary category defined by the active business configuration, such as project inquiry, sales inquiry, service or support inquiry, general inquiry, or human escalation.

FR-007: The system should support secondary category tags when an inquiry spans multiple needs, while preserving one primary category for queueing and reporting.

FR-008: The system shall store a confidence indicator or rationale for each classification.

FR-009: The system shall allow staff to correct the classification.

FR-010: The system shall track classification corrections for reporting and later improvement.

FR-011: The system shall extract known details from the customer message into structured fields.

FR-012: The system shall identify missing fields based on inquiry category and mark an inquiry as incomplete when any minimum useful field for its primary category is missing.

FR-013: The system shall support configurable intake fields by business type, including fields such as request type, customer or organization, contact details, site or location, current stage, needs or issue description, timeline or urgency, available documents or media, stakeholders involved, and preferred follow-up channel.

FR-014: The system shall generate suggested follow-up prompts for missing information.

FR-015: The system shall distinguish between information needed for qualified follow-up and information needed for quotation or technical decision-making.

FR-016: The system shall recommend or assign a route to the right team, owner, or workflow based on inquiry type, confidence, urgency, risk, and available information.

FR-017: The system shall require staff review before follow-up when the inquiry is uncertain, incomplete, low-confidence, high-risk, or commitment-related.

FR-018: The system shall allow staff to assign or reassign an inquiry owner.

FR-019: The system shall flag uncertain, technical, commercial, safety-sensitive, unusual, or low-confidence inquiries for human review.

FR-020: The system shall avoid autonomous customer-facing commitments about design, quotation, procurement, installation timing, compliance, or service resolution.

FR-021: The system should support auto-assignment for high-confidence, low-risk categories only after the route rules are configured and staff can still correct the assignment.

FR-022: The system shall maintain a structured log of all captured inquiries.

FR-023: The system shall allow staff to view inquiry details, category, extracted fields, missing fields, recommended route, owner, confidence, and status.

FR-024: The system shall support statuses including New, Needs Info, Ready for Review, Assigned, In Progress, Escalated, and Closed.

FR-025: The system shall allow staff to update inquiry status.

FR-026: The system shall retain an audit trail of staff corrections for classification, routing, owner, fields, and status.

FR-027: The system shall report inquiry volume by date or period.

FR-028: The system shall report inquiry volume by category.

FR-029: The system shall report incomplete inquiries and missing-information patterns.

FR-030: The system shall report routed owner or workflow counts.

FR-031: The system shall report unresolved or aging inquiries.

FR-032: The system should report staff correction or override rate as a proxy for AI and routing accuracy.

FR-033: The system should report response or follow-up speed when comparison data is available.

FR-034: The system shall provide an intake queue showing captured inquiries, categories, status, recommended owner or workflow, missing-information indicator, urgency indicator if available, and last updated time.

FR-035: The system shall allow staff to filter the intake queue by status, category, owner or workflow, and unresolved or aging inquiries.

FR-036: The system shall provide an inquiry detail view showing original message, extracted fields, missing fields, recommended route, confidence, suggested next step, current status, owner or workflow, and correction history.

FR-037: The system shall provide a reporting view with the simple reporting outputs defined in the Reporting requirements.

FR-038: The system shall allow staff to correct AI output from the inquiry detail view, including category, secondary tags, extracted fields, route, owner, next step, and status.

FR-039: The system shall record staff corrections as part of the inquiry activity history.

FR-040: The system shall support business-specific configuration for inquiry categories, required fields, routing rules, escalation rules, and approved response guidance.

FR-041: The system shall allow the MVP to operate with seeded demo configuration if production business configuration is unavailable.

FR-042: The system should separate business-specific configuration from the underlying Getaka Concierge product model so multiple future segments can be supported later.

### NonFunctional Requirements

NFR-001 Reliability: The MVP should capture every inquiry entered through the selected demo intake path.

NFR-002 Accuracy: Classification, extraction, and routing recommendations must be measurable and correctable by staff.

NFR-003 Safety: Technical, commercial, safety-sensitive, unusual, ambiguous, commitment-related, or low-confidence cases must be escalated or held for staff confirmation rather than handled as autonomous commitments.

NFR-004 Usability: Staff should be able to understand inquiry status, missing details, recommended route, and next action without training-heavy workflows.

NFR-005 Performance: Demo inquiry classification, extraction, and routing recommendation should complete quickly enough to feel near real-time to staff.

NFR-006 Privacy: Customer, contact, site, document, and project information must be treated as sensitive, even in MVP demos.

NFR-007 Maintainability: The system should separate message capture, AI classification, field extraction, routing recommendation, inquiry logging, status tracking, and reporting.

NFR-008 Extensibility: The architecture should support future messaging integrations and additional segment templates without rewriting the core inquiry model.

NFR-009 Auditability: Staff corrections and status changes should be retained so the team can review accuracy and improve routing rules.

### Additional Requirements

- No required starter or greenfield template is specified. Epic 1 Story 1 should choose a conservative staff-facing web app foundation using the team's preferred web framework, a modular API server, and a relational database.
- Implement the MVP as a lightweight staff-facing web application backed by a modular API and relational database.
- Separate the code into clear modules for channel/demo intake, inquiry records, AI enrichment, routing and exceptions, status and audit, reporting, and configuration.
- Start with Messenger as the first intake channel. Keep simulated inbox or manual message-entry intake available for demo validation, local testing, and fallback.
- Normalize captured messages into a common `InboundMessage` format so later connectors can map Messenger, Viber, email, website forms, web chat, and phone-call notes into the same pipeline.
- Store channel metadata, sender information, timestamps, original messages, normalized messages, and attachment references where available.
- Create one durable `Inquiry` record per captured message and prevent duplicate records for repeat processing.
- Set captured inquiries to initial status `New` before enrichment.
- Use schema-bound AI output for classification, secondary tags, extracted fields, missing fields, confidence, rationale, recommended route, human-review flag, and suggested next step or follow-up prompt.
- Validate AI output before persistence; invalid AI output must not update trusted inquiry data.
- Load the active business configuration before AI enrichment so allowed categories, required fields, routing rules, escalation rules, confidence policy, and safety rules constrain the output.
- Store the active business configuration version on every inquiry, qualification, route decision, hold, and correction event that depends on configuration rules.
- Apply deterministic escalation and missing-field checks after AI output validation.
- Route high-confidence, low-risk inquiries automatically only when route rules are configured.
- Route incomplete, low-confidence, high-risk, urgent, technical, commercial, sensitive, unusual, or commitment-related inquiries to staff review or escalation.
- Prevent autonomous customer-facing commitments for quotation, technical advice, procurement, installation dates, service resolution, design decisions, or compliance decisions.
- Preserve all AI suggestions, route recommendations or auto-route results, staff corrections, route changes, owner changes, and status events as auditable history.
- Keep AI-suggested values separate from canonical staff-confirmed or policy-confirmed inquiry values so reporting can distinguish suggestion, current truth, and correction history.
- Model routing targets as configurable workflows or queues, not hard-coded UI labels.
- Include route result data that distinguishes AI recommendation, rule-based auto-route, and staff-confirmed assignment.
- Support status transitions across `New`, `Needs Info`, `Ready for Review`, `Assigned`, `In Progress`, `Escalated`, and `Closed`.
- Enforce lifecycle rules so `New` does not become `Assigned` without AI enrichment, `Needs Info` does not become `Assigned` without staff confirmation or required-field resolution, `Escalated` is not auto-routed as confirmed, and `Closed` preserves prior history.
- Store business-specific categories, required field rules, routing rules, escalation and exception rules, confidence policy, and approved response guidance separately from the reusable Getaka Concierge product model.
- Allow seeded demo configuration in code or database for the first demo; Allied Metals can be one example configuration, but the core product should not depend on Allied Metals-only categories or fields.
- Treat customer, contact, site, document, and project information as sensitive.
- Store only information needed for intake, routing, follow-up, and reporting.
- Use simple staff authentication for demo unless the implementation decision selects no-auth local demo or role-based access.
- Capture attachment references or document-presence notes first; full file storage is optional and should be added only if validation requires it.
- If the MVP only stores attachment references, make clear that file contents were not processed.
- Use synchronous processing for demo unless classification latency becomes disruptive; background jobs can be added later.
- Deploy to a local or simple hosted demo environment.
- Build a golden inquiry corpus covering common service, sales, support, and project-based inquiry patterns, including quote or pricing requests, ambiguous multi-category messages, missing required fields, urgent or sensitive cases, and informal or multilingual messages if expected. Include Allied Metals-style samples only as one demo configuration set.
- Add AI output contract tests for invalid schema rejection, unknown categories routing to human review, low confidence escalation, missing required field detection, prohibited autonomous commitments, and separate storage of staff corrections.
- Add lifecycle transition tests for allowed and blocked status transitions.
- Add audit and accountability checks proving each AI recommendation, route result, staff correction, route change, owner change, and status event is traceable.
- Add stale-update and assignment-conflict checks for staff corrections, owner changes, and status transitions.
- Add attachment handling checks for reference-only storage, and file metadata, access control, retention, and deletion behavior if file storage is added.
- Keep the MVP out of full CRM, quotation system, domain-specific design or calculation tools, helpdesk replacement, or project management scope.

### UX Design Requirements

No separate UX Design document was found. Staff-facing product surface requirements are currently captured in PRD functional requirements FR-034 through FR-039 and the architecture's staff workspace requirements.

### FR Coverage Map

FR-001: Epic 1 - Create inquiry records from captured customer messages.
FR-002: Epic 1 - Store required message, sender, channel, timestamp, source, and status metadata.
FR-003: Epic 1 - Support demo-level intake through simulated inbox, manual entry, or selected first channel.
FR-004: Epic 1 - Preserve future channel connector extensibility.
FR-005: Epic 1 - Prevent duplicate inquiry records.
FR-006: Epic 2 - Classify inquiries using active business configuration.
FR-007: Epic 2 - Support secondary tags while preserving one primary category.
FR-008: Epic 2 - Store confidence indicator or rationale.
FR-009: Epic 3 - Allow staff to correct classification.
FR-010: Epic 3 - Track classification corrections for reporting and improvement.
FR-011: Epic 2 - Extract known details into structured fields.
FR-012: Epic 2 - Detect missing configured fields and mark incomplete inquiries.
FR-013: Epic 2 - Support configurable intake fields by business type.
FR-014: Epic 2 - Generate suggested follow-up prompts for missing information.
FR-015: Epic 2 - Distinguish qualified follow-up information from commitment-level information.
FR-016: Epic 2 - Automatically route or assign high-confidence, low-risk inquiries and recommend routes when confirmation is needed.
FR-017: Epic 2 - Hold uncertain, incomplete, low-confidence, high-risk, or commitment-related inquiries for staff review.
FR-018: Epic 3 - Allow staff to assign or reassign inquiry owners.
FR-019: Epic 2 - Flag uncertain, technical, commercial, safety-sensitive, unusual, or low-confidence inquiries for human review.
FR-020: Epic 2 - Prevent autonomous customer-facing commitments.
FR-021: Epic 2 - Support auto-assignment only for configured high-confidence, low-risk categories while remaining correctable.
FR-022: Epic 3 - Maintain a structured inquiry log for staff operations.
FR-023: Epic 3 - Let staff view inquiry details, extracted fields, missing fields, route, owner, confidence, and status.
FR-024: Epic 3 - Support the defined inquiry status model.
FR-025: Epic 3 - Allow staff to update inquiry status.
FR-026: Epic 3 - Retain audit trail of staff corrections across classification, routing, owner, fields, and status.
FR-027: Epic 4 - Report inquiry volume by date or period.
FR-028: Epic 4 - Report inquiry volume by category.
FR-029: Epic 4 - Report incomplete inquiries and missing-information patterns.
FR-030: Epic 4 - Report routed owner or workflow counts.
FR-031: Epic 4 - Report unresolved or aging inquiries.
FR-032: Epic 4 - Report staff correction or override rate.
FR-033: Epic 4 - Report response or follow-up speed when comparison data exists.
FR-034: Epic 3 - Provide intake queue for staff scanning.
FR-035: Epic 3 - Allow queue filtering by status, category, owner/workflow, and unresolved or aging inquiries.
FR-036: Epic 3 - Provide inquiry detail view with original message, extracted fields, route, status, and correction history.
FR-037: Epic 4 - Provide reporting view.
FR-038: Epic 3 - Allow staff to correct AI output from inquiry detail.
FR-039: Epic 3 - Record staff corrections in inquiry activity history.
FR-040: Epic 1 - Support business-specific configuration for categories, required fields, routing rules, escalation rules, and approved response guidance.
FR-041: Epic 1 - Allow MVP operation with seeded demo configuration.
FR-042: Epic 1 - Separate business-specific configuration from the reusable Concierge product model.

## Epic List

### Epic 1: Configurable Inquiry Intake and Durable Log

Staff can run a seeded demo configuration, capture customer messages, prevent duplicates, and keep a durable inquiry log that can support future channels and business types.

**FRs covered:** FR-001, FR-002, FR-003, FR-004, FR-005, FR-040, FR-041, FR-042

**Implementation notes:** This epic should establish the boring foundation: staff-facing app shell, modular API, relational persistence, common inbound-message shape, canonical inquiry model, seed configuration, inquiry creation, and the first event/audit spine. It should not build full production channel integrations or a self-service admin suite.

### Epic 2: Qualification and Policy-Based Routing

The system turns captured messages into structured inquiry records, detects missing information, evaluates confidence and risk, and uses deterministic routing policy to automatically route high-confidence, low-risk inquiries to the configured owner or workflow. Manual or deterministic qualification should exist before AI-assisted qualification so the product remains useful and testable even when AI output is unavailable or rejected. Exceptions are flagged or held for staff review instead of being treated as confirmed.

**FRs covered:** FR-006, FR-007, FR-008, FR-011, FR-012, FR-013, FR-014, FR-015, FR-016, FR-017, FR-019, FR-020, FR-021

**Implementation notes:** This epic should establish manual or deterministic qualification first, then add schema-bound AI output, active business configuration, deterministic missing-field checks, deterministic escalation checks, route rules, and safety guardrails. AI qualification output should be separate from canonical inquiry values and routing decisions: AI produces suggested category, extracted fields, missing fields, confidence, and risk flags; staff or policy-confirmed values remain canonical; routing policy decides whether to auto-assign or hold. The routine path is automatic routing; the exception path creates staff-review work for Epic 3.

### Epic 3: Exception Workbench and Staff Control

Staff can monitor inquiry flow, resolve exceptions, correct system decisions, override routes, assign or reassign owners, update statuses, and preserve audit history without becoming a required step for routine work.

**FRs covered:** FR-009, FR-010, FR-018, FR-022, FR-023, FR-024, FR-025, FR-026, FR-034, FR-035, FR-036, FR-038, FR-039

**Implementation notes:** This epic is not the default routing path. It provides visibility and human control for exceptions, corrections, accountability, and operational follow-through. It should emit durable correction, override, assignment, and status events so reporting can measure what changed and why.

### Epic 4: Operational Reporting and Improvement Signals

Leaders and staff can see inquiry volume, category mix, missing-information patterns, routed owners, unresolved items, correction rate, and response or follow-up speed when comparison data exists.

**FRs covered:** FR-027, FR-028, FR-029, FR-030, FR-031, FR-032, FR-033, FR-037

**Implementation notes:** Reporting should build from inquiry, route, hold, status, and correction events created in earlier epics. It should stay simple and demo-useful, avoiding advanced analytics.

## Canonical Inquiry State Model

The MVP must implement status transitions as an explicit state machine before relying on queue filters or reporting.

| From status | Allowed next statuses | Required condition |
| --- | --- | --- |
| `New` | `Needs Info`, `Ready for Review`, `Assigned`, `Escalated`, `Closed` | `Assigned` requires qualification plus configured route or explicit staff action. |
| `Needs Info` | `Ready for Review`, `Assigned`, `Escalated`, `Closed` | `Assigned` requires required-field resolution or staff confirmation. |
| `Ready for Review` | `Assigned`, `Needs Info`, `Escalated`, `Closed` | Staff or deterministic policy has enough information for review. |
| `Assigned` | `In Progress`, `Needs Info`, `Escalated`, `Closed` | Owner or workflow exists. |
| `In Progress` | `Needs Info`, `Escalated`, `Closed` | Work has started under an owner or workflow. |
| `Escalated` | `Assigned`, `In Progress`, `Closed` | Staff confirmation is required; escalated inquiries cannot become auto-confirmed route results. |
| `Closed` | None by default | Prior history remains visible; reopening can be added later if required. |

Every status transition must record from status, to status, actor type, actor id if available, timestamp, reason or note when provided, and whether the transition was accepted or blocked.

## Epic 1: Configurable Inquiry Intake and Durable Log

Staff can run a seeded demo configuration, capture customer messages, prevent duplicates, and keep a durable inquiry log that can support future channels and business types.

### Story 1.1: Seed a Generic Business Configuration

As an operations lead,
I want to define a seeded business configuration for inquiry categories, required fields, routing targets, escalation rules, and approved guidance,
So that Getaka Concierge can run a demo workflow without hardcoding one company or vertical.

**Acceptance Criteria:**

**Given** the MVP is initialized with seeded demo data
**When** staff opens or runs the system
**Then** at least one active business configuration is available
**And** the configuration includes a stable configuration identifier, configuration version, inquiry categories, required field rules, route targets, escalation rules, confidence policy placeholders, and approved response guidance.

**Given** a seeded business configuration exists
**When** the system processes an inquiry later
**Then** the inquiry can reference the active business configuration by identifier and version
**And** the core product model does not depend on Allied Metals-specific categories or fields.

**Given** a second non-Allied demo configuration is added
**When** the system loads available configurations
**Then** both configurations can coexist without changing core inquiry code
**And** each configuration can define its own categories, required fields, route targets, escalation rules, and version history.

### Story 1.2: Capture a Messenger or Demo Inquiry

As a staff user,
I want Messenger messages or demo sample messages captured into the system,
So that the business can test the intake workflow through the first selected channel while retaining demo fallback.

**Acceptance Criteria:**

**Given** an active business configuration exists
**When** a Messenger message is received or staff submits a manual or simulated customer message
**Then** the system creates a durable inquiry record
**And** the inquiry status is set to `New`.

**Given** staff submits a customer message
**When** the inquiry is created
**Then** the record stores the original message, source, channel, sender name or identifier if available, received timestamp, processing status, and active business configuration identifier and version
**And** only information needed for intake, routing, follow-up, and reporting is stored.

**Given** Messenger intake or the selected demo fallback path is available
**When** a valid customer inquiry is received or entered
**Then** the MVP captures the inquiry reliably
**And** staff can find the created record in the inquiry log.

### Story 1.3: Normalize Inbound Message Metadata

As a product team member,
I want captured messages normalized into a common inbound-message shape,
So that future channel connectors can reuse the same intake pipeline.

**Acceptance Criteria:**

**Given** a message is received through Messenger or entered through the manual or simulated intake path
**When** the system normalizes it
**Then** it produces a common inbound-message shape containing source channel, sender identifier, sender name if available, original message, normalized message, received timestamp, and attachment references if present
**And** the inquiry service can create an inquiry from that normalized shape.

**Given** a future connector maps Viber, email, website forms, web chat, or phone-call notes into the same shape
**When** the inquiry service receives the normalized message
**Then** inquiry creation does not require connector-specific business logic
**And** connector-specific metadata remains optional and isolated.

**Given** a message references photos, documents, screenshots, forms, drawings, site details, equipment lists, or other attachments
**When** file storage is not enabled
**Then** the system records attachment references or document-presence notes only
**And** the system does not imply that file contents were processed.

### Story 1.4: Prevent Duplicate Inquiry Creation

As a staff user,
I want repeated processing of the same customer message to avoid creating duplicate active inquiries,
So that the inquiry log stays trustworthy.

**Acceptance Criteria:**

**Given** a message with the same channel message identifier has already created an inquiry
**When** the same message is processed again
**Then** the system does not create a second active inquiry
**And** the existing inquiry is returned or referenced.

**Given** a message is retried without a stable channel message identifier
**When** the sender, normalized content, source channel, and received time fall within the configured duplicate window
**Then** the system records the message as a duplicate candidate or holds it with a duplicate-suspected reason
**And** it does not silently discard the message.

**Given** two messages have partial overlap but differ materially in request details
**When** the duplicate check runs
**Then** the system records the duplicate-check result without discarding the new message silently
**And** ambiguous duplicate cases are linked as duplicate candidates or held for staff review once exception handling exists.

### Story 1.5: Record Foundational Inquiry Events

As an operations lead,
I want the system to emit durable events for intake activity,
So that later oversight and reporting can explain what happened without inferring everything from current state.

**Acceptance Criteria:**

**Given** a message is received through the demo intake path
**When** the system accepts the message
**Then** it records a `message_received` event
**And** the event includes inquiry reference if available, source, timestamp, actor type, and relevant metadata.

**Given** a new inquiry is created
**When** persistence succeeds
**Then** the system records an `inquiry_created` event
**And** the event preserves the active business configuration identifier and version.

**Given** a duplicate or possible duplicate is detected
**When** the duplicate check completes
**Then** the system records a `duplicate_detected` or `duplicate_suspected` event
**And** the event includes enough context to support later audit and reporting.

## Epic 2: Qualification and Policy-Based Routing

The system turns captured messages into structured inquiry records, detects missing information, evaluates confidence and risk, and uses deterministic routing policy to automatically route high-confidence, low-risk inquiries to the configured owner or workflow. Manual or deterministic qualification should exist before AI-assisted qualification so the product remains useful and testable even when AI output is unavailable or rejected. Exceptions are flagged or held for staff review instead of being treated as confirmed.

### Story 2.1: Establish Manual Qualification and Routing Baseline

As a staff user,
I want to classify, complete, route, hold, or assign an inquiry without AI,
So that the product has a trustworthy operational baseline before AI assistance is introduced.

**Acceptance Criteria:**

**Given** an inquiry exists with an active business configuration version
**When** staff manually qualifies the inquiry
**Then** staff can set the primary category, secondary tags if needed, structured fields, missing fields, route target, hold reason, owner or workflow, and suggested next action
**And** the current canonical inquiry values are stored separately from any future AI-suggested values.

**Given** route rules are configured for the active business configuration version
**When** deterministic routing runs without AI output
**Then** the system can route or hold the inquiry using configured category, required-field, risk, and route-target rules
**And** the route result records assignment mode as `manual`, `rule_based`, or `staff_confirmed`.

**Given** staff changes category, fields, missing-field status, route target, owner, hold reason, or status
**When** the change is saved
**Then** the previous value, new value, actor, timestamp, configuration version where relevant, and optional note are recorded as auditable history.

### Story 2.2: Define the AI Qualification Contract

As a product team member,
I want AI qualification output to follow a strict structured schema,
So that routing, review, and reporting can rely on validated data instead of free-text AI responses.

**Acceptance Criteria:**

**Given** an inquiry is ready for qualification
**When** AI enrichment runs
**Then** the output must include primary category, optional secondary tags, extracted fields, missing fields, confidence, confidence rationale, risk flags, suggested route, human-review flag, and suggested next step or follow-up prompt
**And** output that does not match the schema is rejected.

**Given** AI output is rejected
**When** the system updates the inquiry
**Then** trusted inquiry fields are not overwritten with invalid data
**And** the inquiry is held for staff review with a validation failure reason.

**Given** AI output is valid
**When** it is persisted
**Then** it remains reviewable and auditable
**And** it is separate from canonical staff-confirmed values and the deterministic routing decision.

### Story 2.3: Classify Inquiries Using Active Business Configuration

As a staff user,
I want captured inquiries classified using the active business configuration,
So that the system can organize work across different business types without hardcoded categories.

**Acceptance Criteria:**

**Given** an inquiry references an active business configuration
**When** classification runs
**Then** the system selects one primary category from that configuration version
**And** it stores confidence and rationale for the classification.

**Given** an inquiry appears to span multiple categories
**When** classification runs
**Then** the system may store secondary tags
**And** it still preserves one primary category for queueing, routing, and reporting.

**Given** the inquiry does not fit any configured category with sufficient confidence
**When** classification completes
**Then** the system flags the inquiry for human escalation or staff review
**And** it does not treat the route as confirmed.

### Story 2.4: Extract Configured Fields and Detect Missing Information

As a staff user,
I want the system to extract known details and identify missing required fields,
So that routine inquiries can move forward and incomplete inquiries can be handled clearly.

**Acceptance Criteria:**

**Given** an inquiry has an active business configuration and primary category
**When** field extraction runs
**Then** the system extracts known details into configured structured fields
**And** each extracted field can retain source and confidence metadata.

**Given** required field rules exist for the primary category
**When** extraction completes
**Then** the system identifies missing required fields
**And** the inquiry is marked incomplete when any minimum useful field is missing.

**Given** the inquiry includes information needed for qualified follow-up but not enough for quotation, technical advice, schedule commitment, procurement, or service-resolution promises
**When** missing information is evaluated
**Then** the system distinguishes follow-up readiness from commitment readiness
**And** it prevents unsupported customer-facing commitments.

### Story 2.5: Generate Safe Follow-Up Guidance

As a staff user,
I want suggested next steps or follow-up prompts for missing information,
So that staff can respond faster without the system making unsafe promises.

**Acceptance Criteria:**

**Given** an inquiry is missing required fields
**When** qualification completes
**Then** the system generates a suggested follow-up prompt or internal next-step note
**And** the suggestion references the missing fields plainly.

**Given** an inquiry requests a quote, technical advice, procurement commitment, installation date, design decision, compliance decision, or service-resolution promise
**When** the system generates guidance
**Then** the guidance avoids autonomous customer-facing commitments
**And** the inquiry is flagged for staff confirmation when needed.

**Given** approved response guidance exists in the active business configuration
**When** a suggested follow-up is generated
**Then** the system uses that guidance as a constraint
**And** it records the generated suggestion as reviewable data.

### Story 2.6: Apply Deterministic Routing Policy

As an operations lead,
I want routing decisions made by deterministic policy over AI qualification output and business configuration,
So that routine inquiries are automatically assigned only when safe.

**Acceptance Criteria:**

**Given** an inquiry has valid qualification output
**When** confidence is at or above the configured threshold, required fields are present, no blocking risk flags exist, and a configured route target exists
**Then** the system automatically routes or assigns the inquiry to the configured owner, queue, team, or workflow
**And** the route decision records reason, confidence, assignment mode, active configuration version, and timestamp.

**Given** an inquiry is missing required fields, has low confidence, contains blocking risk flags, has no matching route target, has conflicting extracted fields, or falls outside configured categories
**When** routing policy runs
**Then** the system holds the inquiry for staff review or escalation
**And** it records a named hold reason.

**Given** routing policy makes a decision
**When** the inquiry is updated
**Then** AI qualification output remains separate from canonical inquiry values and the routing decision
**And** the system can explain what the AI suggested, what the policy decided, and why.

### Story 2.7: Record Qualification and Routing Events

As an operations lead,
I want qualification, route, and hold decisions recorded as durable events,
So that exception handling and reporting can trace the automated workflow.

**Acceptance Criteria:**

**Given** AI qualification completes successfully
**When** qualification output is persisted
**Then** the system records a `qualification_completed` event
**And** the event references category, confidence, missing-field status, risk flags, and business configuration version.

**Given** routing policy automatically assigns an inquiry
**When** the assignment is saved
**Then** the system records a `route_decided` or `inquiry_assigned` event
**And** the event includes route target, assignment mode, reason, and actor type.

**Given** routing policy holds an inquiry
**When** the hold is saved
**Then** the system records a `hold_created` event
**And** the event includes the named hold reason.

## Epic 3: Exception Workbench and Staff Control

Staff can monitor inquiry flow, resolve exceptions, correct system decisions, override routes, assign or reassign owners, update statuses, and preserve audit history without becoming a required step for routine work.

### Story 3.1: Show the Inquiry Queue

As a staff user,
I want a queue of captured, routed, held, incomplete, and escalated inquiries,
So that I can monitor inquiry flow without manually approving every item.

**Acceptance Criteria:**

**Given** inquiries exist in the system
**When** staff opens the inquiry queue
**Then** the queue shows customer name or identifier, channel, category, status, recommended or assigned owner/workflow, missing-information indicator, urgency indicator if available, and last updated time
**And** automatically routed inquiries are visible without requiring staff action.

**Given** staff needs to focus on specific work
**When** staff filters the queue
**Then** the queue can filter by status, category, owner or workflow, unresolved inquiries, and aging inquiries
**And** held or escalated inquiries are easy to distinguish from routine routed inquiries.

**Given** an inquiry is uncertain, incomplete, high-risk, or commitment-related
**When** it appears in the queue
**Then** the queue makes the exception or hold reason visible
**And** staff can open the inquiry detail to resolve it.

### Story 3.2: Show Inquiry Detail and Decision History

As a staff user,
I want to open an inquiry detail view with the original message, extracted details, route, status, and history,
So that I can understand what happened and decide whether intervention is needed.

**Acceptance Criteria:**

**Given** staff opens an inquiry detail
**When** the detail loads
**Then** it shows the original message, AI summary if available, canonical primary category, AI-suggested category if available, secondary tags, extracted fields, missing fields, confidence, suggested next step, route result, owner or workflow, current status, and activity history
**And** sensitive customer, contact, site, document, and project information is treated as sensitive in the UI.

**Given** the system automatically routed an inquiry
**When** staff reviews the inquiry detail
**Then** staff can see what the AI suggested, what the routing policy decided, and why
**And** the detail view does not imply staff approval was required for routine routing.

**Given** an inquiry is held for staff review
**When** staff opens the inquiry detail
**Then** the hold reason and missing or risky details are visible
**And** staff can decide the next action from the same view.

### Story 3.3: Correct AI Output and Override Route Decisions

As a staff user,
I want to correct AI output and override route decisions when needed,
So that the system remains trustworthy without making staff touch every inquiry.

**Acceptance Criteria:**

**Given** staff identifies an incorrect category, secondary tag, extracted field, route, owner, next step, or status
**When** staff submits a correction
**Then** the system updates the inquiry with the corrected value
**And** the previous value, new value, actor, timestamp, correction type, and optional note are recorded.

**Given** another staff member or system process has changed the same inquiry since the detail view loaded
**When** staff attempts to save a correction, owner change, route override, or status transition from stale data
**Then** the system detects the stale update or assignment conflict
**And** it prevents silent overwrite while preserving both attempted and current values for review.

**Given** staff overrides an automatically assigned route
**When** the override is saved
**Then** the inquiry owner or workflow changes to the selected target
**And** the system records a route override event with previous assignment, new assignment, actor, timestamp, and reason if provided.

**Given** staff corrects classification or route data
**When** reporting later calculates correction or override rates
**Then** the correction is available as a measurable event
**And** AI output, rule-based output, and staff-confirmed data remain distinguishable.

### Story 3.4: Resolve Held Exceptions

As a staff user,
I want to resolve held inquiries by adding missing information, assigning an owner, escalating, or closing,
So that exceptions do not block routine inquiry flow.

**Acceptance Criteria:**

**Given** an inquiry is held because information is missing
**When** staff adds the required information or confirms a follow-up path
**Then** staff can move the inquiry to `Ready for Review`, `Assigned`, or `Closed` according to allowed transitions
**And** the status change is recorded.

**Given** an inquiry is held because of low confidence, ambiguity, high risk, sensitivity, or commitment language
**When** staff resolves the exception
**Then** staff can assign an owner/workflow, escalate, or close the inquiry
**And** the resolution records the actor, timestamp, and reason.

**Given** an inquiry is escalated
**When** staff attempts to mark it as automatically routed and confirmed
**Then** the system prevents the invalid transition
**And** the inquiry remains traceable with its escalation history.

### Story 3.5: Manage Status Transitions and Audit History

As an operations lead,
I want inquiry status changes and staff actions to follow explicit transition rules,
So that the business has a reliable operational record.

**Acceptance Criteria:**

**Given** an inquiry exists
**When** staff updates status
**Then** the system supports `New`, `Needs Info`, `Ready for Review`, `Assigned`, `In Progress`, `Escalated`, and `Closed`
**And** each status change records from status, to status, actor type, actor id if available, note if provided, and timestamp.

**Given** an inquiry is `New`
**When** staff or the system attempts to mark it `Assigned`
**Then** the system requires qualification or explicit staff action
**And** the transition is recorded or blocked according to policy.

**Given** an inquiry is `Needs Info`
**When** staff attempts to mark it `Assigned`
**Then** the system requires staff confirmation or required-field resolution
**And** blocked transitions preserve prior status and history.

**Given** an inquiry is `Closed`
**When** staff views its history
**Then** prior status changes, corrections, route changes, owner changes, and notes remain visible
**And** the system does not delete audit history.

## Epic 4: Operational Reporting and Improvement Signals

Leaders and staff can see inquiry volume, category mix, missing-information patterns, routed owners, unresolved items, correction rate, and response or follow-up speed when comparison data exists.

### Story 4.1: Show the Reporting View

As an operations lead,
I want a simple reporting view for inquiry activity,
So that I can understand whether Getaka Concierge is improving intake and handoff quality.

**Acceptance Criteria:**

**Given** inquiry, route, hold, status, and correction events exist
**When** an operations lead opens the reporting view
**Then** the MVP view shows inquiry volume, routed count, held count by reason, unresolved or aging inquiries, and correction or override count
**And** unavailable metrics are shown as unavailable rather than fabricated.

**Given** advanced metrics such as follow-up speed, category trends, or response improvement claims do not have enough comparison data
**When** staff opens the reporting view
**Then** those metrics are omitted or labeled unavailable
**And** the report does not imply operational improvement that cannot be measured from durable records.

**Given** reporting data is generated
**When** the system calculates metrics
**Then** metrics are derived from durable records and events
**And** reporting does not infer critical history only from current inquiry state.

### Story 4.2: Report Volume, Categories, and Routing Outcomes

As an operations lead,
I want to see inquiry volume, category mix, and routed owner or workflow counts,
So that I can understand demand patterns and operational load.

**Acceptance Criteria:**

**Given** inquiries exist across one or more dates or periods
**When** the report is viewed
**Then** it shows inquiry volume by date or period
**And** the report can reflect the selected date range if filtering is available.

**Given** inquiries have primary categories
**When** the category report is viewed
**Then** it shows inquiry volume by category
**And** category counts respect the active business configuration used by each inquiry.

**Given** route decisions or assignments exist
**When** the routing report is viewed
**Then** it shows routed owner or workflow counts
**And** automatic routing, staff-confirmed assignment, and staff override outcomes remain distinguishable when data exists.

### Story 4.3: Report Incomplete, Aging, and Unresolved Inquiries

As an operations lead,
I want to see incomplete, aging, and unresolved inquiry patterns,
So that staff can reduce repeated clarification and missed follow-up.

**Acceptance Criteria:**

**Given** inquiries have missing-field evaluations
**When** the incomplete-inquiry report is viewed
**Then** it shows incomplete inquiry counts and missing-information patterns
**And** the report can identify which fields are most commonly missing.

**Given** inquiries remain open beyond the configured aging threshold
**When** the unresolved or aging report is viewed
**Then** it shows unresolved or aging inquiries
**And** the report includes status, owner or workflow, last updated time, and age.

**Given** held inquiries exist
**When** reporting summarizes hold activity
**Then** it shows hold counts by named reason where available
**And** it distinguishes missing information from low confidence, high risk, no route match, duplicate suspicion, and config errors.

### Story 4.4: Report Correction Rate and Follow-Up Speed

As an operations lead,
I want to see staff correction rates and response or follow-up speed when comparison data exists,
So that I can evaluate AI/routing quality and operational improvement.

**Acceptance Criteria:**

**Given** staff correction and override events exist
**When** the correction report is viewed
**Then** it shows staff correction or override rate
**And** corrections can be counted by type, such as classification, field, route, owner, next step, or status.

**Given** route and status events exist
**When** the system calculates handoff or follow-up speed
**Then** it can report time from inquiry creation to first route, hold, assignment, or staff action when data exists
**And** it clearly labels which speed measurement is being shown.

**Given** comparison data is unavailable
**When** staff opens the follow-up speed report
**Then** the system shows that comparison data is not available
**And** it does not fabricate improvement claims.
