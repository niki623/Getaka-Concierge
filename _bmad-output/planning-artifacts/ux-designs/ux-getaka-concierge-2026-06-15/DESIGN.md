---
name: Getaka Concierge
description: Visual identity spine for a staff-facing inquiry intake, routing, and exception workbench.
status: draft
sources:
  - ../../getaka-concierge/project-brief.md
  - ../../getaka-concierge/prd.md
  - ../../getaka-concierge/technical-architecture.md
  - ../../getaka-concierge/epics.md
  - ../../getaka-concierge/epics-and-stories-review.md
updated: 2026-06-15
colors:
  surface-base: '#F7F8FA'
  surface-panel: '#FFFFFF'
  surface-subtle: '#EFF2F5'
  surface-selected: '#E8F0FE'
  ink-primary: '#111827'
  ink-secondary: '#475467'
  ink-muted: '#667085'
  ink-disabled: '#98A2B3'
  border-default: '#D0D5DD'
  border-subtle: '#EAECF0'
  primary: '#1D4ED8'
  primary-soft: '#DBEAFE'
  on-primary: '#FFFFFF'
  review: '#B45309'
  review-soft: '#FEF3C7'
  success: '#047857'
  success-soft: '#D1FAE5'
  risk: '#B42318'
  risk-soft: '#FEE4E2'
  ai: '#6D28D9'
  ai-soft: '#EDE9FE'
  focus-ring: '#2563EB'
typography:
  title:
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 24px
    fontWeight: '650'
    lineHeight: '1.25'
    letterSpacing: '0'
  section:
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 18px
    fontWeight: '650'
    lineHeight: '1.35'
    letterSpacing: '0'
  body:
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.5'
    letterSpacing: '0'
  table:
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.45'
    letterSpacing: '0'
  label:
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1.35'
    letterSpacing: '0'
  mono:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace'
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1.4'
    letterSpacing: '0'
rounded:
  sm: 4px
  md: 6px
  lg: 8px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '8': 32px
  '10': 40px
  page-x: 24px
  panel-gap: 16px
components:
  app-shell:
    background: '{colors.surface-base}'
    foreground: '{colors.ink-primary}'
    gutter: '{spacing.page-x}'
  queue-row:
    background: '{colors.surface-panel}'
    selected-background: '{colors.surface-selected}'
    border: '{colors.border-subtle}'
    radius: '{rounded.sm}'
  detail-panel:
    background: '{colors.surface-panel}'
    border: '{colors.border-default}'
    radius: '{rounded.lg}'
  button-primary:
    background: '{colors.primary}'
    foreground: '{colors.on-primary}'
    radius: '{rounded.md}'
  status-badge:
    radius: '{rounded.full}'
    font: '{typography.label}'
  review-banner:
    background: '{colors.review-soft}'
    foreground: '{colors.review}'
    radius: '{rounded.md}'
  risk-banner:
    background: '{colors.risk-soft}'
    foreground: '{colors.risk}'
    radius: '{rounded.md}'
  ai-suggestion:
    background: '{colors.ai-soft}'
    foreground: '{colors.ai}'
    radius: '{rounded.md}'
---

## Brand & Style

[ASSUMPTION] Getaka Concierge should read as an operational workbench, not a chatbot, marketing site, or full CRM. The visual posture is quiet, dense, and accountable: staff should immediately understand what came in, what the system inferred, what still needs human judgment, and what changed over time.

The brand expression is "front desk with an audit trail." Surfaces should feel calm under volume, with strong information hierarchy, clear exception states, and restrained use of color. Color exists to carry operational meaning: route, review, risk, AI suggestion, or success. It should not be decorative.

## Colors

The palette is built for staff triage and long-running operations work.

- **Base surfaces** use `{colors.surface-base}`, `{colors.surface-panel}`, and `{colors.surface-subtle}` to separate app chrome, active work panels, and secondary grouped content without heavy borders.
- **Primary blue** (`{colors.primary}`) is reserved for confirmed primary actions, active navigation, and focus state. It should not be used for every AI or status element.
- **Review amber** (`{colors.review}` / `{colors.review-soft}`) means human attention is required, missing information exists, or the inquiry is held.
- **Risk red** (`{colors.risk}` / `{colors.risk-soft}`) means blocked, unsafe, stale, invalid, or escalation-worthy. It is not used for routine "Needs Info" work unless the inquiry is also high risk.
- **Success green** (`{colors.success}` / `{colors.success-soft}`) means routed, assigned, resolved, or confirmed. It does not mean "the AI was correct."
- **AI violet** (`{colors.ai}` / `{colors.ai-soft}`) marks system suggestions, extracted values, confidence, and rationale before they become canonical staff- or policy-confirmed values.

Do not rely on color alone. Every color-coded state must include readable text, iconography where useful, and accessible labels.

## Typography

Use a system sans-serif stack through the product. This is an operations tool; typography should support scanning, comparison, and correction rather than brand flourish.

- `{typography.title}` for page titles and major detail headings.
- `{typography.section}` for panels such as "Original message," "Missing fields," "Route decision," and "Activity."
- `{typography.body}` for normal form copy and explanatory text.
- `{typography.table}` for dense queue cells, compact metadata, and report tables.
- `{typography.label}` for form labels, badges, filter labels, and compact state labels.
- `{typography.mono}` for inquiry IDs, message IDs, confidence thresholds, event names, and configuration versions.

No all-caps navigation. No negative letter spacing. Numeric reporting values should use tabular numeral behavior when available.

## Layout & Spacing

The default desktop layout is a split staff workspace:

- Left or main region: intake queue with filters and saved views.
- Right or secondary region: selected inquiry detail when screen width allows.
- Detail can become a full page on narrower screens.

Use `{spacing.page-x}` for page gutters, `{spacing.panel-gap}` between operational panels, and the 4px-based spacing scale for compact form and table layouts. Dense screens are acceptable, but density must come from alignment and grouping, not cramped controls.

The inquiry detail view should group content in this order: status/header, original message, AI suggestions versus canonical values, missing fields, routing/owner, safe next step, and activity history. Reporting uses the same visual system: compact metric strips first, then tables.

## Elevation & Depth

Use tonal layering and 1px borders before shadows. Shadows may appear on dialogs, popovers, and sticky overlays only. The core workbench should not look like a stack of floating cards.

Primary depth rule: a panel is important because of placement and title, not because it is lifted. The queue and detail panel should remain stable while data updates.

## Shapes

Use compact radii: `{rounded.sm}` for rows and inputs, `{rounded.md}` for buttons and banners, `{rounded.lg}` for dialogs and major panels, `{rounded.full}` only for small badges and avatar-like identity markers.

Avoid oversized rounded cards and pill-heavy layouts. The product should feel precise and operational.

## Components

- **App shell** - `{components.app-shell}`. Left navigation, top workspace controls, and a content region. Navigation labels are functional: Queue, Reporting, Configuration.
- **Queue row** - `{components.queue-row}`. Fixed-height rows where practical. Selected state uses `{colors.surface-selected}`. Include channel, sender, category, status, owner/workflow, hold reason, missing-info indicator, and last updated time.
- **Detail panel** - `{components.detail-panel}`. The trust-building surface. Use clear section headings, field tables, and side-by-side "Suggested" versus "Current" comparisons where the distinction matters.
- **Primary button** - `{components.button-primary}`. Use only for confirmed actions such as Save correction, Assign, Mark in progress, or Create inquiry. Destructive or escalation actions use the risk treatment.
- **Status badge** - `{components.status-badge}`. Text must be explicit: New, Needs Info, Ready for Review, Assigned, In Progress, Escalated, Closed. Do not use icon-only status.
- **Review banner** - `{components.review-banner}`. Use for missing fields, low confidence, no route match, duplicate suspected, or staff review required.
- **Risk banner** - `{components.risk-banner}`. Use for invalid AI output, stale update conflict, unsafe commitment language, or blocked transitions.
- **AI suggestion block** - `{components.ai-suggestion}`. Visually marks values that came from AI or deterministic inference and are not yet canonical unless policy-confirmed.
- **Activity timeline** - Simple vertical list, newest first or oldest first by explicit product choice. Each event includes actor, event type, timestamp, before/after when relevant, and configuration version when applicable.
- **Reporting metric** - Compact tiles or table summary cells. If data is unavailable, show "Unavailable" rather than a zero or fabricated improvement claim.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Make canonical values visually distinct from AI suggestions | Let AI output look like staff-confirmed truth |
| Use amber for review/holds and red only for risk/blocking | Turn every status into a different bright color |
| Keep the queue dense, aligned, and sortable | Make the queue a collection of large decorative cards |
| Show missing fields and hold reasons in plain text | Hide exception reasons behind tooltips only |
| Preserve audit and configuration-version metadata in compact form | Remove operational metadata to make the screen look cleaner |
| Label unavailable metrics as unavailable | Imply response-speed gains before comparison data exists |
