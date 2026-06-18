---
title: Getaka Concierge PRD
status: draft
created: 2026-06-03
updated: 2026-06-11
source: project-brief.md
workflow: bmad-prd
---

# Getaka Concierge PRD

## 1. Product Overview

Getaka Concierge is an AI-powered inquiry intake and coordination layer for service, sales, and project-based businesses that receive frequent customer messages across channels such as Facebook Messenger, Viber, SMS, phone calls, Instagram, email, and web chat.

The product should be generic at its core: it captures messy inbound inquiries, classifies them using the active business configuration, extracts known details, identifies missing information, recommends or assigns the next owner or workflow, and keeps a lightweight record for follow-up and reporting.

The MVP should validate whether Getaka Concierge can turn unclear customer inquiries into structured, routed, trackable work without becoming a full CRM, project management system, quoting system, domain-specific expert tool, or generic chatbot. Allied Metals or a similar project-based supplier can be used as a seeded demo configuration, but the product should not be built around one company or one vertical.

## 2. Goals

- Capture sales, service, support, appointment, and project inquiries that currently arrive through scattered communication channels.
- Classify inquiries into useful operational categories defined by the active business configuration.
- Extract known details and identify missing information needed for follow-up.
- Recommend or assign the right team, owner, or workflow based on inquiry type, confidence, and risk.
- Require staff review only when the inquiry is uncertain, incomplete, high-risk, or involves a customer-facing commitment.
- Maintain a lightweight inquiry log with status visibility.
- Provide simple reporting on inquiry volume, category mix, incomplete inquiries, routing outcomes, and response patterns.

## 3. Primary MVP Validation Focus

The MVP should prove that Getaka Concierge can reduce one expensive operational mess for small-to-mid service, sales, and project-based businesses: unclear customer inquiries that require repeated clarification before the right staff member can act.

The first demo should show a messy inquiry becoming a handoff-ready record. The product should make it obvious what the customer is asking for, what information is already known, what is still missing, who should own the next step, and whether staff review is required.

## 4. Non-Goals

- The MVP will not automate domain-specific expert decisions such as medical advice, engineering, design, legal advice, code compliance, or specialized technical recommendations.
- The MVP will not generate final quotations or commit to pricing, procurement, stock availability, or delivery timelines without human review.
- The MVP will not replace staff or remove human judgment from technical, commercial, sensitive, or customer-facing decisions.
- The MVP will not implement full production integrations across all messaging channels.
- The MVP will not implement a full CRM, helpdesk, construction management, or project management platform.
- The MVP will not process payments.
- The MVP will not support advanced analytics, production-level security hardening, or enterprise compliance.

## 5. Users and Stakeholders

### Buyer

The buyer is the business owner, operations leader, clinic manager, sales lead, service manager, or project coordination decision maker responsible for response speed, intake quality, and staff efficiency.

### Day-to-Day User

The day-to-day user is the staff member handling incoming inquiries, qualifying customer needs, and coordinating the next step.

### End Customer

The end customer is a consumer, patient, property lead, field-service customer, business buyer, or project stakeholder asking about a service, appointment, product, job, support issue, or project need.

## 6. MVP Anchor Workflow

The first MVP workflow focuses on turning an unclear customer inquiry into a structured handoff.

1. A customer sends a project or support inquiry.
2. Getaka Concierge captures the message.
3. The AI identifies the inquiry type.
4. The AI extracts known details and flags missing information.
5. The AI recommends or assigns the right team, owner, or workflow based on confidence and risk.
6. Staff intervenes when information is missing, confidence is low, the route is uncertain, or the inquiry involves quotation, technical advice, scheduling promises, procurement, or service commitments.
7. The inquiry status is tracked until the next step is clear.

## 7. First Demo Scenario

The first demo should open on an intake queue with realistic sample inquiries already loaded. The main demo case should be a vague message such as:

> Hi, I need help with a job next week. Can someone give me a quote?

Getaka Concierge should turn that message into a structured record showing:

- inquiry type: configured sales, service, support, appointment, or project category.
- missing details: customer or organization, contact details, location, request scope, urgency or timeline, relevant documents or media, and preferred follow-up channel.
- recommended workflow: configured owner, queue, or team for first follow-up.
- human-review warning: not enough information for quotation or commitment.
- suggested next step: ask for missing details before quote, schedule, or service commitment.
- status: Needs Info or Ready for Review, depending on configured completeness rules.

The staff user should be able to confirm or adjust the category, route, owner, missing fields, suggested next step, and status in the inquiry detail view.

## 8. Core User Journeys

### UJ-1: New Sales, Service, or Project Inquiry

A customer sends a message asking about a service, appointment, product, job, or project. Getaka Concierge captures the message, classifies it using the active business configuration, extracts available details such as request type, customer or organization, location, stage, needs, urgency, timeline, and attachments, then flags missing information and recommends a route to the appropriate intake owner.

### UJ-2: Quote, Product, or Scope Inquiry

A customer asks about pricing, product/service fit, availability, scope, or requirements. Getaka Concierge captures the request, identifies whether it is a standalone sales inquiry or part of a larger job or project, then creates a structured record with known needs, missing specifications, and a recommended owner.

### UJ-3: Appointment, Job, or Field Service Inquiry

A customer asks to book, schedule, inspect, install, visit, repair, or perform work at a site. Getaka Concierge captures the request, identifies the likely configured service category, collects known location and timing details, flags missing information, and recommends the next owner or workflow.

### UJ-4: Support, Follow-Up, or Existing Customer Inquiry

An existing or prospective customer asks about support, follow-up, repair, maintenance, troubleshooting, rescheduling, warranty, or a previous job. Getaka Concierge captures the issue, identifies the support category, collects available account, item, site, urgency, and contact details, and recommends routing to the support or operations workflow.

### UJ-5: Staff Reviews Exceptions and Corrects the Handoff

When an inquiry is incomplete, uncertain, high-risk, or commitment-related, the staff user reviews a structured inquiry record with extracted details, missing information, recommended route, confidence indicator, and suggested next step. The staff user can confirm or adjust the category, route, owner, fields, and status before follow-up. High-confidence, low-risk inquiries may be routed without mandatory review, while remaining visible and correctable.

### UJ-6: Leadership Reviews Inquiry Activity

Business leadership or operations staff reviews simple reporting that shows inquiry volume, category mix, incomplete inquiries, routed owners, aging or unresolved items, and staff corrections.

## 9. MVP Product Surface

The MVP should be a lightweight staff-facing web experience, not a customer-facing website builder or full operations suite.

### Intake Queue

The intake queue is the main working view for staff. It should show captured inquiries with customer name or identifier, channel, inquiry category, status, recommended owner or workflow, missing-information indicator, urgency indicator if available, and last updated time.

The queue should allow staff to filter by status, category, owner or workflow, and unresolved or aging inquiries.

The queue should support quick scan indicators for Needs Info, Ready for Review, Escalated, confidence level, inquiry type, and recommended team or workflow.

### Inquiry Detail View

The inquiry detail view should show the original customer message, extracted fields, missing fields, recommended route, confidence indicator, suggested next step, current status, owner or workflow, and staff correction history.

Staff should be able to edit extracted fields, change the category, change the owner or workflow, update status, and copy or use suggested follow-up prompts.

The inquiry detail view should be the main trust-building surface. It should include:

- original inquiry.
- AI summary.
- detected inquiry type and secondary tags.
- extracted fields.
- missing information.
- recommended workflow and owner.
- confidence indicator.
- human-review warnings.
- suggested customer reply or internal note.
- activity and status history.
- confirm, adjust, assign, escalate, and close actions.

When the AI is wrong, staff should be able to correct the category, edit extracted fields, override the route, add a note, and confirm the corrected next step without leaving the detail view.

### Reporting View

The reporting view should show simple operational summaries: inquiry volume, category mix, incomplete inquiries, unresolved or aging inquiries, routed owner or workflow counts, and staff correction count.

### Configuration View

The MVP may use seeded demo configuration, but the product should still expose or document the configured inquiry categories, required fields, routing rules, and escalation rules used in the demo.

## 10. Inquiry Categories and Required Fields

### Inquiry Categories

The MVP should classify inquiries into primary categories defined by the active business configuration. The default seed taxonomy should be broad enough to support service, sales, support, appointment, and project-based workflows:

- Sales or product inquiry: customer asks about pricing, availability, service fit, product fit, or commercial details.
- Appointment or booking inquiry: customer asks about scheduling, availability, rescheduling, or visit coordination.
- Service or job request: customer asks for field work, repair, maintenance, inspection, installation, or other service delivery.
- Project inquiry: customer asks about a larger scoped project, renovation, setup, fit-out, implementation, or multi-step engagement.
- Support or existing-customer inquiry: customer asks about an existing job, service, warranty, issue, follow-up, or after-sales support.
- General inquiry: customer asks a broad or administrative question that does not yet fit another category.
- Human escalation: inquiry is unclear, high-risk, technical, commercial, sensitive, urgent, or requires a human commitment.

The system may add secondary tags when an inquiry crosses categories, but it should still choose one primary category for queueing and reporting.

### Required Fields by Inquiry Type

Every inquiry should support a configurable common field set: customer name or organization, sender identifier, contact details, channel, original message, request type, site or location if relevant, urgency or timeline, available documents or media, and preferred follow-up channel.

For a sales or product inquiry, minimum useful fields may include customer name or organization, contact details, product or service interest, quantity or scope if relevant, budget or price sensitivity if provided, location if relevant, timeline or urgency, and preferred follow-up channel.

For an appointment or booking inquiry, minimum useful fields may include customer name, contact details, requested service or appointment type, preferred date or time, location or branch if relevant, urgency, and preferred follow-up channel.

For a service or job request, minimum useful fields may include customer name or organization, contact details, service needed, location, urgency, issue description, photos or documents if available, previous job or account context if known, and preferred follow-up channel.

For a project inquiry, minimum useful fields may include customer name or organization, contact details, project type, site or location, current stage, rough scope, timeline, stakeholders involved, documents or media if available, and preferred follow-up channel.

For a support or existing-customer inquiry, minimum useful fields may include customer name or organization, contact details, issue type, affected service, product, job, appointment, or project if known, location if relevant, urgency, documents or photos if available, and preferred follow-up channel.

## 11. Routing, Review, and Status Rules

### Routing Rules

The MVP should recommend or assign routing based on primary inquiry category first:

- Sales or product inquiry -> sales intake workflow.
- Appointment or booking inquiry -> scheduling or front-desk workflow.
- Service or job request -> service operations or dispatch workflow.
- Project inquiry -> project or account intake workflow.
- Support or existing-customer inquiry -> support or operations workflow.
- General inquiry -> general intake workflow.
- Human escalation -> staff review workflow.

The routing result should be visible to staff and easy to change. High-confidence, low-risk inquiries may be assigned to a workflow automatically. The MVP should not treat AI routing as final for uncertain, incomplete, high-risk, or commitment-related inquiries.

### Human Review Rules

Staff confirmation is required before customer-facing commitments, quotations, technical advice, procurement commitments, installation dates, or service-resolution promises.

The system should require human review when confidence is low, the message contains unclear technical details, the inquiry spans multiple categories, the customer requests a quote or commitment, or the request appears urgent or sensitive.

### Status Model

The MVP should use a small status model:

- New: captured but not yet reviewed.
- Needs Info: missing information is required before qualified follow-up.
- Ready for Review: structured record needs staff confirmation before follow-up or commitment.
- Assigned: owner or workflow has been confirmed.
- In Progress: staff has started follow-up or handling.
- Escalated: inquiry requires higher-skill or higher-authority review.
- Closed: no further action is currently needed.

## 12. Functional Requirements

### Inquiry Capture

- FR-001: The system shall create an inquiry record from each captured customer message.
- FR-002: Each inquiry record shall store at least sender name or identifier, channel, message content, timestamp, source, and processing status.
- FR-003: The MVP shall support demo-level intake from a simulated inbox, manually entered sample messages, or another first intake channel selected for the demo.
- FR-004: The system should be designed so future channel connectors can be added for Messenger, Viber, email, website forms, web chat, and phone-call notes.
- FR-005: The system shall prevent duplicate inquiry records when the same message is processed more than once.

### Classification

- FR-006: The system shall classify each inquiry into one primary category defined by the active business configuration, such as project inquiry, sales inquiry, service or support inquiry, general inquiry, or human escalation.
- FR-007: The system should support secondary category tags when an inquiry spans multiple needs, while preserving one primary category for queueing and reporting.
- FR-008: The system shall store a confidence indicator or rationale for each classification.
- FR-009: The system shall allow staff to correct the classification.
- FR-010: The system shall track classification corrections for reporting and later improvement.

### Information Extraction and Missing Detail Detection

- FR-011: The system shall extract known details from the customer message into structured fields.
- FR-012: The system shall identify missing fields based on inquiry category and mark an inquiry as incomplete when any minimum useful field for its primary category is missing.
- FR-013: The system shall support configurable intake fields by business type, including fields such as request type, customer or organization, contact details, site or location, current stage, needs or issue description, timeline or urgency, available documents or media, stakeholders involved, and preferred follow-up channel.
- FR-014: The system shall generate suggested follow-up prompts for missing information.
- FR-015: The system shall distinguish between information needed for qualified follow-up and information needed for quotation or technical decision-making.

### Routing and Human Confirmation

- FR-016: The system shall recommend or assign a route to the right team, owner, or workflow based on inquiry type, confidence, urgency, risk, and available information.
- FR-017: The system shall require staff review before follow-up when the inquiry is uncertain, incomplete, low-confidence, high-risk, or commitment-related.
- FR-018: The system shall allow staff to assign or reassign an inquiry owner.
- FR-019: The system shall flag uncertain, technical, commercial, safety-sensitive, unusual, or low-confidence inquiries for human review.
- FR-020: The system shall avoid autonomous customer-facing commitments about design, quotation, procurement, installation timing, compliance, or service resolution.
- FR-021: The system should support auto-assignment for high-confidence, low-risk categories only after the route rules are configured and staff can still correct the assignment.

### Inquiry Log and Status Tracking

- FR-022: The system shall maintain a structured log of all captured inquiries.
- FR-023: The system shall allow staff to view inquiry details, category, extracted fields, missing fields, recommended route, owner, confidence, and status.
- FR-024: The system shall support statuses including New, Needs Info, Ready for Review, Assigned, In Progress, Escalated, and Closed.
- FR-025: The system shall allow staff to update inquiry status.
- FR-026: The system shall retain an audit trail of staff corrections for classification, routing, owner, fields, and status.

### Reporting

- FR-027: The system shall report inquiry volume by date or period.
- FR-028: The system shall report inquiry volume by category.
- FR-029: The system shall report incomplete inquiries and missing-information patterns.
- FR-030: The system shall report routed owner or workflow counts.
- FR-031: The system shall report unresolved or aging inquiries.
- FR-032: The system should report staff correction or override rate as a proxy for AI and routing accuracy.
- FR-033: The system should report response or follow-up speed when comparison data is available.

### Staff-Facing Views

- FR-034: The system shall provide an intake queue showing captured inquiries, categories, status, recommended owner or workflow, missing-information indicator, urgency indicator if available, and last updated time.
- FR-035: The system shall allow staff to filter the intake queue by status, category, owner or workflow, and unresolved or aging inquiries.
- FR-036: The system shall provide an inquiry detail view showing original message, extracted fields, missing fields, recommended route, confidence, suggested next step, current status, owner or workflow, and correction history.
- FR-037: The system shall provide a reporting view with the simple reporting outputs defined in the Reporting requirements.
- FR-038: The system shall allow staff to correct AI output from the inquiry detail view, including category, secondary tags, extracted fields, route, owner, next step, and status.
- FR-039: The system shall record staff corrections as part of the inquiry activity history.

### Configuration

- FR-040: The system shall support business-specific configuration for inquiry categories, required fields, routing rules, escalation rules, and approved response guidance.
- FR-041: The system shall allow the MVP to operate with seeded demo configuration if production business configuration is unavailable.
- FR-042: The system should separate business-specific configuration from the underlying Getaka Concierge product model so multiple future segments can be supported later.

## 13. Non-Functional Requirements

- NFR-001 Reliability: The MVP should capture every inquiry entered through the selected demo intake path.
- NFR-002 Accuracy: Classification, extraction, and routing recommendations must be measurable and correctable by staff.
- NFR-003 Safety: Technical, commercial, safety-sensitive, unusual, ambiguous, commitment-related, or low-confidence cases must be escalated or held for staff confirmation rather than handled as autonomous commitments.
- NFR-004 Usability: Staff should be able to understand inquiry status, missing details, recommended route, and next action without training-heavy workflows.
- NFR-005 Performance: Demo inquiry classification, extraction, and routing recommendation should complete quickly enough to feel near real-time to staff.
- NFR-006 Privacy: Customer, contact, site, document, and project information must be treated as sensitive, even in MVP demos.
- NFR-007 Maintainability: The system should separate message capture, AI classification, field extraction, routing recommendation, inquiry logging, status tracking, and reporting.
- NFR-008 Extensibility: The architecture should support future messaging integrations and additional segment templates without rewriting the core inquiry model.
- NFR-009 Auditability: Staff corrections and status changes should be retained so the team can review accuracy and improve routing rules.

## 14. MVP Acceptance Criteria

- AC-001: Given a sample customer message, the system creates a structured inquiry record.
- AC-002: Given a captured inquiry and active business configuration, the system classifies it into one configured primary category or human escalation.
- AC-003: Given an incomplete project or support inquiry, the system extracts known details and identifies missing information.
- AC-004: Given a high-confidence, low-risk inquiry, the system routes or recommends the correct team, owner, or workflow for follow-up.
- AC-005: Given staff review, the system allows staff to confirm or adjust classification, extracted fields, route, owner, and status.
- AC-006: Given a technical, commercial, safety-sensitive, unusual, ambiguous, or low-confidence inquiry, the system flags it for human review and avoids unsupported commitments.
- AC-007: Given a set of inquiries, the system produces simple reporting on volume, categories, incomplete records, routed owners or workflows, unresolved items, and corrections.
- AC-008: Given seeded business configuration, the system uses configured inquiry categories, required fields, routing rules, and escalation rules.
- AC-009: Given multiple captured inquiries, staff can view them in an intake queue and filter by status, category, owner or workflow, and unresolved or aging inquiries.
- AC-010: Given a single inquiry, staff can open a detail view showing original message, extracted fields, missing fields, confidence, recommended route, suggested next step, status, and correction history.
- AC-011: Given a vague inquiry with missing required details for the active business configuration, the system marks the inquiry as incomplete and shows the exact missing fields.
- AC-012: Given a support message with issue details, the system recommends the support workflow and requires human review before promising a resolution.
- AC-013: Given staff changes an AI-recommended route, the system records the corrected route, staff note if provided, and activity history entry.
- AC-014: Given low classification confidence, the system routes the inquiry to human escalation or staff review instead of treating the route as confirmed.

## 15. Success Metrics

- Inquiry capture rate: percentage of incoming customer messages captured and logged through the selected demo path.
- Classification accuracy: percentage of inquiries categorized correctly after staff review.
- Extraction completeness: percentage of inquiry records with required fields extracted or flagged as missing.
- Routing accuracy: percentage of inquiries routed or recommended to the correct team, owner, or workflow after staff review.
- Intake completion rate: percentage of inquiries with enough required information for qualified follow-up.
- Time to qualified inquiry record: time from first customer message to a usable internal intake record.
- Follow-up speed: AI-assisted response or acknowledgment time compared with manual response time.
- Handoff clarity: staff judgment that the inquiry record contains enough context to continue without restarting the conversation.
- Back-and-forth reduction: decrease in repetitive clarification messages before staff can assess the inquiry.
- Support request traceability: percentage of support or existing-customer requests with clear issue, context, and next step.
- Reporting usefulness: staff or leadership judgment that reports support operational decisions.

## 16. Risks

- Inquiry workflows may vary significantly across service, sales, support, appointment, and project-based businesses.
- The MVP may overclassify ambiguous inquiries if categories are too narrow or confidence thresholds are too loose.
- Staff may distrust the system if early routing recommendations are wrong or hard to correct.
- Full channel integrations may require more effort than the MVP can support.
- Customer messages may omit details, photos, documents, location, request scope, urgency, decision-maker context, or other required fields needed for follow-up.
- Project and support inquiries may involve commercial, technical, safety, or timing expectations that require human judgment.
- If Getaka Concierge becomes a full system of record too early, scope may expand into CRM or project management territory.

## 17. Assumptions and Open Questions

### Assumptions

- Getaka Concierge should remain generic across service, sales, support, appointment, and project-based segments.
- The MVP can use one seeded demo business configuration to make validation concrete; Allied Metals-style project intake can be one example configuration, not the core product model.
- The MVP can start with a simulated inbox or manually entered messages for demo validation.
- Facebook Messenger may be an early real intake channel for Philippine businesses, but the first production channel should be selected based on the chosen demo business and its actual inquiry flow.
- The MVP will focus on intake, qualification, routing, exception review, inquiry logging, status tracking, and simple reporting.
- Staff confirmation is required for uncertain, incomplete, high-risk, or commitment-related inquiries, but not necessarily for every high-confidence low-risk inquiry.
- Business-specific categories, required fields, routing rules, and escalation rules can be seeded for the first demo.
- Getaka Concierge should remain lightweight and avoid becoming a full CRM, project management platform, quoting tool, helpdesk replacement, or domain-specific expert system in the MVP.

### Architecture-Blocking Questions

- Which business configuration should be used for the first demo, and which other segments should be represented in seed data?
- Which intake channel should be selected first for the chosen demo business: Messenger, Viber, email, website form, web chat, phone-call notes, Instagram, or another source?
- Should Getaka Concierge be the lightweight system of record for MVP inquiries, or should it push records into an existing spreadsheet, CRM, or tracker?
- Who are the first routing owners or workflows for the chosen demo business?
- What confidence threshold should trigger human escalation or prevent route recommendation?
- How should the MVP handle attachments such as photos, documents, drawings, forms, screenshots, equipment lists, or site details: store files, store links, or only note their presence?
- Should Getaka Concierge only suggest next steps, or should it also draft customer replies for staff approval?

### Product Validation Questions

- What exact fields are mandatory before an inquiry is considered qualified for follow-up in each target segment?
- Which inquiry types should be included in the first demo: sales, appointment, service/job request, support, project, general, or escalation?
- What documents, photos, site details, account details, measurements, screenshots, or other context are commonly needed before staff can assess an inquiry?
- What response-time or intake-completeness improvement would make the product compelling?
- What project value, inquiry volume, or staff workload level is needed before the product is worth paying for?
