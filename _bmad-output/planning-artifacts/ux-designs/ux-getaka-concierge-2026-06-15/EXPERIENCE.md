---
name: Getaka Concierge
status: draft
sources:
  - ../../getaka-concierge/project-brief.md
  - ../../getaka-concierge/prd.md
  - ../../getaka-concierge/technical-architecture.md
  - ../../getaka-concierge/epics.md
  - ../../getaka-concierge/epics-and-stories-review.md
updated: 2026-06-15
---

# Getaka Concierge - Experience Spine

> Draft fast-path UX specification. Paired with `DESIGN.md`; visual token decisions live there. This spine owns information architecture, behavior, states, interactions, accessibility, and journeys. Spine wins on conflict with later mockups.

## Foundation

Single-surface responsive staff-facing web application. Primary daily users are inquiry coordinators who monitor the queue, review exceptions, correct system output, assign owners, resolve held items, and keep inquiry status current. Operations leads use reporting and configuration oversight.

No UI system is specified in the source documents. [ASSUMPTION] The product can be implemented with a conventional web component system such as shadcn/ui plus Tailwind, but this UX spec does not require that choice. `DESIGN.md` is the visual identity reference; this document specifies the behavioral contract.

The MVP is not a customer-facing website builder, chatbot UI, CRM, project management tool, helpdesk replacement, or quotation system. It is a lightweight intake and coordination workbench.

## Information Architecture

| Surface | Reached from | Purpose |
|---|---|---|
| Intake Queue | App open / primary nav | Scan captured, routed, held, incomplete, escalated, and aging inquiries |
| Inquiry Detail | Queue row selection | Understand original message, current canonical values, AI suggestions, route decision, status, missing fields, and activity |
| Manual/Demo Intake | Queue action | Create a manual or simulated customer message for demo validation and testing fallback |
| Held Review | Queue saved view / status filter | Focus on Needs Info, Ready for Review, Escalated, duplicate-suspected, no-route, and low-confidence inquiries |
| Reporting | Primary nav | Review volume, routed count, held count by reason, unresolved/aging items, correction/override count, and unavailable metrics |
| Configuration Reference | Primary nav or admin-only route | Show active business configuration version, categories, required fields, route targets, hold reasons, confidence policy, and response guidance |

The queue is the home surface. Detail opens beside the queue on desktop and as a full-page route on narrower screens. Modal stacks are limited to one layer; correction, assignment, and status changes should be inline panels, drawers, or simple dialogs with explicit save/cancel behavior.

## Voice and Tone

Microcopy should be operational, plain, and accountable. Brand posture lives in `DESIGN.md`.

| Do | Don't |
|---|---|
| "Needs info: site location and timeline missing." | "The AI is confused." |
| "Suggested route: Project intake. Review required before quoting." | "AI assigned this lead." |
| "Cannot suggest a quote yet. Missing scope and site details." | "Ready to quote." |
| "Unavailable until follow-up events exist." | "0% improvement." |
| "Save correction" | "Train the AI" |
| "Duplicate suspected. Review before closing." | "Duplicate found" when only fuzzy matching exists |

Use "suggested" for AI or policy output that is not canonical. Use "current" for staff-confirmed or policy-confirmed values. Use "required" only when driven by the active configuration.

## Component Patterns

Behavioral rules only. Visual treatment lives in `DESIGN.md.Components`.

| Component | Use | Behavioral rules |
|---|---|---|
| Queue table | Intake Queue, Held Review | Row click opens detail. Columns include sender, channel, category, status, owner/workflow, hold reason, missing-info indicator, urgency if available, and last updated. Support filters for status, category, owner/workflow, unresolved, held, and aging. |
| Saved view chip | Queue | Predefined views: All, Held, Needs Info, Ready for Review, Escalated, Assigned, Aging. Chips update filters without losing the selected inquiry. |
| Inquiry detail header | Inquiry Detail | Shows status, owner/workflow, route state, age, channel, and last updated. Status changes are explicit actions, not hidden row edits. |
| Original message panel | Inquiry Detail | Preserves sender, channel, timestamp, original text, normalized message if available, and attachment references. If file contents were not processed, say so. |
| Suggested vs current fields | Inquiry Detail | AI-suggested values and canonical current values appear separately when they differ. Staff can accept, edit, or reject suggested values according to permissions and status rules. |
| Missing-field checklist | Inquiry Detail | Lists missing required fields by active configuration. Each item can be resolved by adding data, marking not applicable with a note, or requesting customer follow-up. |
| Routing panel | Inquiry Detail | Shows recommended route, assigned route, owner/workflow, assignment mode, reason, confidence, and configuration version. Staff can override with a required or optional note based on policy. |
| Follow-up guidance | Inquiry Detail | Shows safe suggested next step or reply draft when in scope. Customer-facing commitments require staff approval. The system must never imply a quote, technical answer, procurement commitment, installation date, or resolution promise is autonomous. |
| Correction form | Inquiry Detail | Edits category, secondary tags, extracted fields, route, owner, next step, or status. Save records previous value, new value, actor, timestamp, correction type, and note when supplied. |
| Activity timeline | Inquiry Detail | Shows message received, inquiry created, qualification completed, route decided, hold created, staff correction, owner change, status change, duplicate event, and conflict event. |
| Reporting summary | Reporting | Uses durable events. Shows unavailable metrics as unavailable. Does not infer missing history from current state alone. |
| Configuration rule table | Configuration Reference | Readable list of active categories, required fields, routing rules, escalation rules, confidence thresholds, hold reasons, and approved response guidance. [ASSUMPTION] Editing configuration is deferred unless implementation scope changes. |

## State Patterns

| State | Surface | Treatment |
|---|---|---|
| Empty queue | Intake Queue | "No inquiries yet." Offer Manual/Demo Intake. Do not show empty analytics as success. |
| New | Queue, Detail | Captured but not enriched or reviewed. Next action: qualification. |
| Qualifying | Queue, Detail | Transient processing state. Show progress without blocking navigation. If processing fails, preserve `New` or hold for review according to error type. |
| Needs Info | Queue, Detail | Missing required fields. Show exact missing fields and safe follow-up guidance. |
| Ready for Review | Queue, Detail | Structured enough to review, but staff confirmation is required before follow-up or commitment. |
| Assigned | Queue, Detail | Owner or workflow confirmed by policy or staff. Show assignment mode: rule-based, AI-assisted, or staff-confirmed. |
| In Progress | Queue, Detail | Staff has started follow-up or handling. Keep missing fields and activity visible. |
| Escalated | Queue, Detail | Higher-skill or higher-authority review required. Auto-route as confirmed is blocked. |
| Closed | Queue, Detail | No further action currently needed. History remains visible and immutable except for permitted notes. |
| Duplicate suspected | Queue, Detail | Fuzzy duplicate. Hold or flag for review; do not silently discard. Exact message-ID duplicates can be prevented. |
| AI output invalid | Detail | Risk banner. Trusted fields are not overwritten. Hold for staff review with validation failure reason. |
| No route match | Queue, Detail | Hold reason is visible. Staff can assign owner/workflow manually. |
| Stale update conflict | Detail | Prevent silent overwrite. Show current values, attempted change, and retry path. |
| Reporting unavailable | Reporting | Label metrics as unavailable when durable events or comparison data do not exist. |

## Interaction Primitives

- Search and filters are first-class. `/` focuses queue search when the user is not editing a field.
- `Enter` opens the highlighted queue row. `Esc` closes the active dialog/drawer or returns focus to the queue from detail.
- Queue rows are clickable, but row-level quick actions must remain accessible by keyboard and visible on touch devices.
- Do not use drag-and-drop for MVP routing or status changes.
- Do not use hover-only controls for correction, assignment, or escalation.
- Correction saves are explicit. Autosave is avoided for audit-significant changes.
- Bulk actions are deferred unless the MVP scope explicitly adds them; exception handling should stay deliberate.
- Modal stacks are limited to one level. If a correction needs confirmation, use inline validation or replace the dialog content rather than opening a second modal.
- Optimistic updates are allowed only when stale-update detection exists. Failed saves preserve the user's attempted values and explain the conflict.
- Status transitions must go through the state machine; controls that would create blocked transitions are disabled or produce a clear blocked-transition message.

## Status And Ownership Model

| Status | Next owner | Expected next action |
|---|---|---|
| New | System or coordinator | Qualify inquiry manually, deterministically, or via AI enrichment |
| Needs Info | Coordinator | Request missing customer details, add known information, or mark field not applicable with note |
| Ready for Review | Coordinator or assigned reviewer | Confirm category, route, owner, next step, and safety before follow-up |
| Assigned | Owner/workflow | Begin follow-up or handling |
| In Progress | Owner/workflow | Continue handling until next step is done or status changes |
| Escalated | Senior staff / specialist / manager | Resolve high-risk, low-confidence, sensitive, technical, commercial, or commitment-related issue |
| Closed | None unless reopened later | Preserve history; no further action currently needed |

[ASSUMPTION] Reopening from Closed is out of MVP unless the state machine explicitly adds it.

## Accessibility Floor

Behavioral requirements. Visual contrast and tokens live in `DESIGN.md`.

- Meet WCAG 2.2 AA for the responsive web surface.
- Every status, hold reason, confidence indicator, and route state must be conveyed by text, not color alone.
- Tables use semantic headers, row labels, and keyboard navigation that preserves reading order.
- Screen readers announce async changes that affect the selected inquiry: qualification complete, route assigned, hold created, save failed, conflict detected.
- Focus is visible on every interactive element and returns predictably after closing dialogs or saving corrections.
- Form errors identify the field, the problem, and the resolution path.
- Touch targets are at least 44px by 44px where practical; compact table controls require accessible expanded targets.
- Reduce Motion disables nonessential transitions and progress animations.
- Sensitive customer, contact, site, document, and project data must not be exposed in decorative previews, browser titles, or unnecessary notifications.

## Responsive & Platform

| Breakpoint | Behavior |
|---|---|
| >= 1280px | Queue and detail can sit side by side. Filters may remain visible. Reporting can show summary strip plus table. |
| 768-1279px | Queue remains primary. Detail opens as full-page route or overlay drawer. Filters collapse into a panel. |
| < 768px | Mobile web supports triage and simple correction only. Queue becomes a compact list, detail is full screen, reporting tables stack, and complex configuration review is read-only. |

Primary use is desktop/laptop web for staff operations. Mobile support is useful for quick review, but the MVP should not optimize complex correction workflows for phone screens before the desktop queue/detail loop is proven.

## Inspiration & Anti-patterns

- **Lifted from shared inbox tools:** the queue as the daily operating surface, with filters for ownership, status, and unresolved work.
- **Lifted from audit-heavy admin tools:** every correction and status change leaves an event trail.
- **Lifted from lightweight issue trackers:** status and ownership should be easy to scan, but routing is not a kanban board in MVP.
- **Rejected - generic chatbot UI:** the product value is structured intake and routing, not conversational novelty.
- **Rejected - full CRM navigation:** accounts, deals, pipelines, and campaign features are out of MVP scope.
- **Rejected - hidden automation:** staff must be able to see what was suggested, what was confirmed, what was changed, and why.
- **Rejected - fabricated analytics:** reporting must use durable events and label unavailable metrics plainly.

## Key Flows

### Flow 1 - Vague quote inquiry becomes a safe follow-up (Mara, inquiry coordinator, Monday 8:30am)

1. Mara opens Getaka Concierge and lands on Intake Queue.
2. A Messenger inquiry reads: "Hi, I need help with a job next week. Can someone give me a quote?"
3. The queue marks it `Needs Info` with missing fields: request scope, site/location, timeline, and preferred follow-up channel.
4. Mara opens Inquiry Detail and sees the original message, AI-suggested category, confidence, missing-field checklist, suggested route, and human-review warning.
5. She edits the category, accepts two extracted fields, and saves a correction note.
6. She uses the safe follow-up guidance to ask for missing details without promising a quote.
7. **Climax:** The inquiry remains trackable as `Needs Info`, with the exact missing fields, next step, and Mara's correction recorded in the activity timeline.

Failure: AI output fails schema validation. The detail view shows invalid output was not trusted, keeps the inquiry held for review, and lets Mara qualify manually.

### Flow 2 - Safe auto-route stays visible and correctable (Rico, inquiry coordinator, mid-shift)

1. Rico filters the queue to `Assigned`.
2. A high-confidence, low-risk service inquiry has been rule-routed to Service Operations.
3. Rico opens detail to spot check the route because the sender mentioned an existing project in the message.
4. The detail view shows AI suggestion, deterministic route decision, assignment mode, confidence, and config version.
5. Rico changes the owner from Service Operations to Project Intake and adds a note explaining the project context.
6. **Climax:** The row updates to the corrected owner, while reporting can still distinguish the original auto-route from Rico's staff override.

Failure: another staff member changed the owner after Rico opened the page. Save is blocked, current and attempted values are shown, and Rico can retry from fresh data.

### Flow 3 - Escalated commitment request is contained (Ana, senior coordinator, Friday afternoon)

1. Ana opens the Held Review saved view.
2. An inquiry is marked `Escalated` because the customer asks for pricing, installation timing, and technical feasibility.
3. Ana opens the detail view and sees the risk reason, original message, missing requirements, and blocked commitment warning.
4. She assigns the inquiry to the project intake workflow and adds a note that quotation and technical review are required before customer commitment.
5. She moves the status to `Ready for Review`.
6. **Climax:** The system has helped route the work without making an unsupported quote, design, procurement, installation, or service-resolution promise.

Failure: Ana attempts to mark the escalated inquiry as auto-confirmed. The transition is blocked and the state machine explains that escalated inquiries require staff-confirmed assignment.

### Flow 4 - Operations lead reviews the first workflow (Leo, operations lead, end of week)

1. Leo opens Reporting.
2. The summary shows inquiry volume, routed count, held count by reason, unresolved/aging inquiries, and correction/override count.
3. Follow-up speed improvement is labeled unavailable because comparison data does not exist yet.
4. Leo filters held reasons and sees that site/location is the most common missing field.
5. **Climax:** Leo has a concrete operational signal to refine intake guidance without mistaking unavailable metrics for poor performance.

Failure: reporting events are incomplete. The view labels affected metrics as unavailable and links to the underlying event coverage issue rather than inferring from current inquiry state alone.

## Open Questions

- Who is the named first daily user for the demo: inquiry coordinator, sales admin, dispatcher, service coordinator, founder, or manager?
- What UI system should implementation inherit from, if any?
- What is the first demo business configuration: exact categories, required fields, route targets, hold reasons, confidence thresholds, and approved response guidance?
- Which first intake channel is real for the demo: Messenger, manual intake, simulated inbox, email, Viber, web form, or phone-call notes?
- Should Getaka Concierge draft customer-facing replies for staff approval, or only internal next-step notes?
- Are attachments reference-only for MVP, or should uploaded files be stored and reviewed?
- What are the exact aging thresholds for unresolved inquiries?
- What roles and permissions are required for coordinators, operations leads, managers, and specialists?
- Should the product support multilingual customer messages in the first demo?
- What brand direction should replace the visual assumptions in `DESIGN.md`?
