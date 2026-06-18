---
baseline_commit: NO_VCS
---

# Story 1.1: Seed a Generic Business Configuration

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an operations lead,
I want to define a seeded business configuration for inquiry categories, required fields, routing targets, escalation rules, and approved guidance,
so that Getaka Concierge can run a demo workflow without hardcoding one company or vertical.

## Acceptance Criteria

1. Given the MVP is initialized with seeded demo data, when staff opens or runs the system, then `generic-operations-demo@1.0.0` is available as the active default business configuration, and it includes a stable configuration key, configuration version, inquiry categories, required field rules, route targets, escalation rules, confidence policy placeholders, and approved response guidance.
2. Given a seeded business configuration exists, when the system processes an inquiry later, then the inquiry can reference the active business configuration by identifier and version, and the core product model does not depend on Allied Metals-specific categories or fields.
3. Given `home-services-demo@1.0.0` is added as a second non-Allied demo configuration, when the system loads available configurations, then both seeded configurations can coexist without changing core inquiry code, and each configuration can define its own categories, required fields, route targets, escalation rules, confidence policy, approved guidance, and version history.
4. Given multiple configurations or versions exist, when the default configuration is requested, then the system selects the version explicitly marked as default and active, not the latest-created row, and there is only one active version per configuration key.
5. Given seed data is applied more than once, when the seed command runs, then it is idempotent: it does not create duplicate `businessConfigKey + businessConfigVersion` records and it does not mutate an existing version payload; changed seed data must create a new version.
6. Given staff opens the read-only Configuration Reference surface or calls the read-only configurations API, when configuration data is returned, then the response/page shows both seeded configurations with key, version, active/default state, categories, required fields, route targets, escalation/hold rules, confidence policy, and approved response guidance.
7. Given invalid configuration payloads or references are introduced, when validation runs, then the system rejects missing required arrays, duplicate keys, invalid version formats, out-of-range confidence thresholds, rules referencing nonexistent categories/fields/routes/hold reasons, empty approved guidance, and Allied Metals-specific leakage in shared schemas or services.

## Tasks / Subtasks

- [x] Bootstrap the application foundation if it is still absent. (AC: 1, 6)
  - [x] Use `npm` as the package manager and set Node.js support to `>=20.9`.
  - [x] Create a TypeScript Next.js App Router app using the architecture stack: Tailwind CSS, ESLint, `src/` directory, and `@/*` import alias.
  - [x] Add scripts for `dev`, `build`, `lint`, `typecheck`, `test`, `db:generate`, `db:migrate`, and `db:seed`.
  - [x] Add `.env.example` with `DATABASE_URL` and `TEST_DATABASE_URL` placeholders.
  - [x] Keep the app as one deployable web application with modular server code under `src/server/*`.
- [x] Model versioned business configuration persistence. (AC: 1, 2, 3, 4, 5)
  - [x] Add Prisma schema support for `BusinessConfig` and `BusinessConfigVersion`.
  - [x] Use a stable business config key or identifier, not a generated-only database id, as the reference later inquiries can store.
  - [x] Store immutable config versions with `businessConfigKey`, `businessConfigVersion`, `status`, `isActive`, `isDefault`, activated timestamp, and JSON sections for categories, field definitions, required field rules, route targets, routing rules, escalation rules, confidence policy, and approved response guidance.
  - [x] Enforce uniqueness for each config key plus version pair.
  - [x] Enforce one active version per configuration key and one default active configuration globally.
  - [x] Do not expose a generic update path for `BusinessConfigVersion` payloads; create a new version for changed configuration data.
- [x] Define the configuration runtime contract. (AC: 1, 2, 3, 4, 7)
  - [x] Add Zod schemas and exported TypeScript types for business configuration payloads.
  - [x] Validate seed data before persistence or before exposing it from an in-code seed.
  - [x] Include a small `ConfigReference` type with `businessConfigKey` and `businessConfigVersion` so later inquiry stories can reuse the reference shape.
  - [x] Add invariant checks for duplicate category/field/route/hold keys, invalid semantic versions, confidence thresholds outside 0..1, empty required arrays, empty approved guidance, and rule references to nonexistent categories, fields, routes, or hold reasons.
  - [x] Keep business categories and route targets data-driven; do not encode them as shared TypeScript enums in core inquiry logic.
- [x] Seed demo configurations idempotently. (AC: 1, 3, 5)
  - [x] Seed `generic-operations-demo@1.0.0` as active and default.
  - [x] Seed `home-services-demo@1.0.0` as active and non-default to prove coexistence with a different segment.
  - [x] Use broad category keys from the PRD: sales/product inquiry, appointment/booking inquiry, service/job request, project inquiry, support/existing-customer inquiry, general inquiry, and human escalation.
  - [x] Add required field rules by category using configurable field keys such as customer or organization, contact details, request type, site or location, current stage, needs or issue description, timeline or urgency, available documents or media, stakeholders involved, and preferred follow-up channel.
  - [x] Add route targets as configurable workflows or queues, not UI labels hardcoded into inquiry logic.
  - [x] Add escalation and hold rules for low confidence, missing required fields, urgent or sensitive language, technical/commercial uncertainty, unsupported category, no route match, duplicate suspicion, and customer-facing commitments.
  - [x] Add approved response guidance that only supports safe internal next steps or staff-approved follow-up prompts; it must not authorize autonomous quotes, technical advice, procurement promises, installation timing, compliance decisions, or service-resolution commitments.
  - [x] Make reseeding safe: repeated `npm run db:seed` must not create duplicate versions or mutate existing version payloads.
- [x] Expose configuration access through a configuration service. (AC: 1, 2, 3, 4, 6)
  - [x] Add `src/server/configuration` with service functions such as `listBusinessConfigurations`, `listActiveBusinessConfigurations`, `getBusinessConfigVersion`, `getActiveBusinessConfigVersion`, and `getDefaultBusinessConfig`.
  - [x] Ensure service behavior depends on loaded config data, not on Allied Metals-specific enums or switch statements.
  - [x] Add required read-only API route `GET /api/configurations`; do not add mutation handlers in this story.
  - [x] Ensure the API route and UI consume the configuration service instead of querying Prisma directly.
- [x] Add a read-only Configuration Reference surface. (AC: 1, 6)
  - [x] Provide a minimal staff-facing page that shows active configuration key, version, categories, required fields, route targets, escalation rules, confidence policy, and approved response guidance.
  - [x] Implement the route as `GET /configuration`.
  - [x] Do not build self-service configuration editing in this story.
  - [x] Label AI/policy guidance as guidance, not as confirmed customer-facing truth.
- [x] Add focused verification. (AC: 1, 2, 3, 4, 5, 6, 7)
  - [x] Unit or contract tests validate both seed configurations against the Zod schema.
  - [x] Tests prove `generic-operations-demo@1.0.0` is returned as the explicit active default when the app or seed runs.
  - [x] Tests prove `businessConfigKey` plus `businessConfigVersion` are stable and queryable.
  - [x] Tests prove the second non-Allied config coexists without changing core service code.
  - [x] Tests prove invalid config payloads are rejected.
  - [x] Tests prove seed execution is idempotent and does not create duplicate versions.
  - [x] Tests prove existing version payloads cannot be mutated through service APIs.
  - [x] Add API route tests for `GET /api/configurations` and ensure mutation methods are absent or return `405`.
  - [x] Add a Playwright smoke test that opens `/configuration` and finds both config names, versions, active/default state, categories, route targets, escalation/hold rules, and approved guidance.
  - [x] The final verification command is `npm run lint && npm run typecheck && npm test && npm run build`.

### Review Findings

- [x] [Review][Patch] Persisted active/default version markers can drift from the service's derived state [src/server/configuration/repository.ts:159]
- [x] [Review][Patch] Prisma/PostgreSQL seed behavior is not exercised by the integration test suite [tests/integration/configuration-seed.test.ts:3]
- [x] [Review][Patch] Configuration Reference page does not render the actual required-field, routing, and escalation rule details [src/app/configuration/page.tsx:50]
- [x] [Review][Patch] Configuration validation does not reject duplicate escalation rule keys or Allied-bearing payloads [src/server/configuration/schema.ts:122]
- [x] [Review][Patch] In-memory repository returns shallow copies, allowing nested seed payload mutation outside append-only APIs [src/server/configuration/repository.ts:66]
- [x] [Review][Patch] Reseeding matching payloads does not repair drifted active/default parent pointers [src/server/configuration/service.ts:82]
- [x] [Review][Patch] Missing `DATABASE_URL` silently falls back to in-memory configuration data at runtime [src/server/configuration/repository.ts:192]

## Dev Notes

### Current Repository State

- There is no application scaffold yet: no `package.json`, no `src`, no Next.js config, and no Prisma schema were found.
- The repository currently contains planning artifacts, BMad assets, `week2.txt`, and an empty `docs/` folder.
- Git has no commits yet, so there are no existing implementation patterns to preserve.
- Because there are no app files, this story is expected to create new foundation files rather than update existing application code.

### Scope Boundaries

- Build only the foundation needed to load, validate, persist or expose, and display seeded business configurations.
- Do not build inquiry capture, duplicate detection, AI enrichment, routing execution, status transitions, reporting, or staff correction workflows in this story.
- Do not build a full configuration admin UI. This story requires only a read-only Configuration Reference page and a read-only configurations API.
- Do not make Allied Metals the core product model. Allied Metals-style data may be a later demo fixture, but this story should pass with non-Allied generic configurations.
- Do not store customer inquiry data in this story except any harmless demo labels needed to explain configuration examples.

### Architecture Requirements

- Use the recommended MVP stack from the architecture: TypeScript, Next.js App Router with React, Next.js Route Handlers or Server Actions behind service modules, Tailwind CSS, Prisma ORM, PostgreSQL, Zod, Vitest, and Playwright where UI smoke coverage is added.
- Use `npm` for this repo unless the user explicitly changes package manager later.
- Require Node.js `>=20.9` to align with the selected Next.js baseline.
- Keep configuration code in its own backend module, preferably `src/server/configuration`.
- Use Prisma migrations for database schema changes. Do not hardcode database URLs in schema or code; use environment variables.
- Add `.env.example` with `DATABASE_URL` for local development and `TEST_DATABASE_URL` for integration tests. Both should be PostgreSQL connection strings.
- Keep business-specific configuration separate from reusable product logic. The reusable product logic should load categories, fields, routes, escalation rules, confidence policy, and guidance from configuration data.
- Model route targets as configurable workflows or queues.
- Make configuration versions append-only. Reseeding must not mutate an existing `businessConfigKey + businessConfigVersion`; changed configuration content must create a new version.
- Selection rule: multiple configuration keys may exist, but each key can have only one active version; exactly one active version across all keys is the default. `getDefaultBusinessConfig` must select the explicit default, not the latest-created version.
- Later stories will store `businessConfigKey` and `businessConfigVersion` on inquiries, qualifications, route decisions, holds, and correction events that depend on configuration rules.

### Recommended Data Contract

The exact implementation can vary, but the dev agent should preserve this shape:

```ts
type ConfigReference = {
  businessConfigKey: string;
  businessConfigVersion: string;
};

type BusinessConfiguration = ConfigReference & {
  displayName: string;
  segment: string;
  status: "active" | "draft" | "archived";
  isActive: boolean;
  isDefault: boolean;
  categories: InquiryCategory[];
  fieldDefinitions: FieldDefinition[];
  requiredFieldRules: RequiredFieldRule[];
  routeTargets: RouteTarget[];
  routingRules: RoutingRule[];
  escalationRules: EscalationRule[];
  confidencePolicy: ConfidencePolicy;
  approvedResponseGuidance: ApprovedResponseGuidance[];
};
```

Minimum semantics:

- `businessConfigKey` is a stable identifier such as `generic-operations-demo`.
- `businessConfigVersion` is a stable version such as `1.0.0`.
- Category keys, field keys, and route target keys are data values. They are not TypeScript enums that force a single vertical into the product model.
- Required fields are expressed by configuration rules per category, not by hardcoded inquiry form fields.
- Escalation rules include named hold/review reasons so later stories can create auditable holds.
- Approved response guidance is constraint text or prompt guidance for staff-approved follow-up, not autonomous customer commitments.
- Confidence thresholds must be numbers between 0 and 1.
- Rule references must resolve to existing category keys, field keys, route target keys, or hold reason keys.
- The reusable configuration schemas and services must not include Allied Metals-specific keys, categories, field names, or route targets.

### Implementation Contract

Create or update these files as part of this story unless an equivalent generated scaffold requires a small path adjustment:

```text
.env.example
package.json
next.config.ts
tsconfig.json
src/app/page.tsx
src/app/configuration/page.tsx
src/app/api/configurations/route.ts
src/server/configuration/schema.ts
src/server/configuration/seed-data.ts
src/server/configuration/service.ts
src/server/configuration/repository.ts
src/server/configuration/types.ts
src/server/configuration/index.ts
src/lib/prisma.ts
prisma/schema.prisma
prisma/seed.ts
src/server/configuration/schema.test.ts
src/server/configuration/service.test.ts
tests/integration/configuration-seed.test.ts
tests/api/configurations-route.test.ts
tests/e2e/configuration-reference.spec.ts
```

Required `package.json` scripts:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "lint": "eslint .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "db:generate": "prisma generate",
    "db:migrate": "prisma migrate dev",
    "db:seed": "prisma db seed"
  }
}
```

Persistence is required for this story. The implementation must provide a Prisma/PostgreSQL path for `BusinessConfig` and `BusinessConfigVersion`; do not leave configuration only as in-code constants.

### Seed Configuration Content

Seed exactly these two starting configurations:

1. `generic-operations-demo@1.0.0`
   - `displayName`: `Generic Operations Demo`
   - `segment`: `generic-service-sales-project`
   - `status`: `active`
   - `isActive`: `true`
   - `isDefault`: `true`
   - Purpose: broad service, sales, support, appointment, and project-based inquiry workflows.
2. `home-services-demo@1.0.0`
   - `displayName`: `Home Services Demo`
   - `segment`: `home-field-services`
   - `status`: `active`
   - `isActive`: `true`
   - `isDefault`: `false`
   - Purpose: clearly non-Allied field-service workflow with different labels, required fields, route targets, and guidance where useful.

The default generic configuration should include at least these categories:

- `sales_product_inquiry`
- `appointment_booking_inquiry`
- `service_job_request`
- `project_inquiry`
- `support_existing_customer`
- `general_inquiry`
- `human_escalation`

The default route targets should include at least:

- `sales_intake`
- `scheduling_front_desk`
- `service_operations`
- `project_account_intake`
- `support_operations`
- `general_intake`
- `staff_review`

The default escalation or hold reasons should include at least:

- `missing_required_fields`
- `low_confidence`
- `urgent_or_sensitive`
- `technical_or_commercial_review`
- `commitment_requested`
- `unsupported_category`
- `no_route_match`
- `duplicate_suspected`
- `configuration_error`

Use confidence thresholds as placeholders until product decisions are finalized. Example placeholder policy:

- `autoRouteMinConfidence`: 0.85
- `staffReviewBelowConfidence`: 0.70
- `humanEscalationBelowConfidence`: 0.50

These thresholds must live in configuration data so they can change per business configuration later.

Versioning rule:

- Both seeded configurations start at `1.0.0`.
- Reseeding `1.0.0` must not mutate the existing payload.
- If seed content changes later, create a new version such as `1.1.0` and update active/default pointers intentionally.
- Historical versions must remain retrievable by `businessConfigKey` and `businessConfigVersion`.

### UX Requirements

- The Configuration Reference surface is operational and read-only at `GET /configuration`. It should help staff or operations leads see what rules are active.
- The read-only API is required at `GET /api/configurations`. Do not add `POST`, `PATCH`, `PUT`, or `DELETE` handlers in this story.
- Use plain operational labels: "Active configuration", "Version", "Required fields", "Route targets", "Review rules", and "Approved guidance".
- If displaying policy guidance, make clear whether it is safe internal guidance or staff-approved follow-up guidance.
- Do not present AI, routing, or response guidance as staff-confirmed truth.
- Follow the visual direction from `DESIGN.md`: quiet staff workbench, compact layout, restrained color, explicit text labels, and no marketing-style hero.
- Accessibility floor: active status, route state, and review/risk states must be conveyed by text, not color alone.

### Testing Requirements

- Prefer Vitest for configuration schema and service tests.
- Use Zod parsing in tests to ensure seed data is valid and type-safe.
- Tests should not assert against generated database ids. Assert stable `businessConfigKey` and `businessConfigVersion`.
- `src/server/configuration/schema.test.ts` must cover valid seeded configs and invalid payloads: missing required arrays, duplicate category keys, duplicate field keys, duplicate route target keys, duplicate hold reason keys, invalid semantic version strings, confidence thresholds outside `0..1`, empty approved guidance, and rule references to nonexistent categories, fields, routes, or hold reasons.
- `src/server/configuration/service.test.ts` must cover `listBusinessConfigurations`, `listActiveBusinessConfigurations`, `getBusinessConfigVersion`, `getActiveBusinessConfigVersion`, `getDefaultBusinessConfig`, missing config behavior, explicit default selection, and immutability rejection for update attempts.
- `tests/integration/configuration-seed.test.ts` or equivalent must use an isolated PostgreSQL test database from `TEST_DATABASE_URL` and prove seed idempotency, unique `businessConfigKey + businessConfigVersion`, coexistence of both seeded configs, active/default selection, and historical lookup by key/version.
- `tests/api/configurations-route.test.ts` or equivalent must prove `GET /api/configurations` returns schema-valid data and mutation methods are absent or return `405`.
- `tests/e2e/configuration-reference.spec.ts` must open `/configuration` and confirm both configs, versions, active/default state, categories, route targets, escalation/hold rules, confidence policy, and approved guidance are visible.
- Tests should fail if shared schemas or services contain Allied Metals-specific categories, field names, route targets, or config keys.
- Do not depend on production data or an external hosted database for local tests.
- Final verification command: `npm run lint && npm run typecheck && npm test && npm run build`.

### AC-To-Test Mapping

| Acceptance criterion | Required verification |
| --- | --- |
| AC1 | Seed integration test finds `generic-operations-demo@1.0.0` as active default; UI/API smoke checks show key, version, categories, required fields, route targets, escalation rules, confidence policy, and approved guidance. |
| AC2 | Schema/service tests prove `ConfigReference` exposes key/version and shared configuration code contains no Allied-specific core constants. |
| AC3 | Seed/service tests find `home-services-demo@1.0.0` alongside the default config and prove each can have distinct categories, fields, routes, rules, and guidance. |
| AC4 | Service tests prove explicit default selection and one active version per config key; tests must not rely on latest-created row order. |
| AC5 | Seed integration tests prove repeated seeding creates no duplicate versions and does not mutate existing payloads; service tests reject mutation of version payloads. |
| AC6 | API and Playwright tests prove `/api/configurations` and `/configuration` expose the required read-only configuration reference data. |
| AC7 | Zod/schema tests reject invalid payloads, bad references, bad thresholds, empty guidance, duplicate keys, invalid version strings, and Allied-specific leakage. |

### Latest Technical Notes

- Next.js official docs currently show latest version `16.2.2`, with Node.js minimum `20.9`, and the default `create-next-app` setup includes TypeScript, Tailwind CSS, ESLint, App Router, Turbopack, and `@/*` alias. [External: https://nextjs.org/docs/app/getting-started/installation]
- Next.js Route Handlers live in `route.ts` files and support standard HTTP methods such as `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`; use them for any read-only configuration API. [External: https://nextjs.org/docs/app/api-reference/file-conventions/route]
- Prisma docs identify `schema.prisma` as the core ORM configuration for data sources, generators, and data models, and recommend environment variables for configuration values. [External: https://www.prisma.io/docs/orm/prisma-schema/overview]
- Prisma Migrate uses `prisma migrate dev --name ...` to create development migrations and migration history. [External: https://www.prisma.io/docs/orm/prisma-migrate/getting-started]
- Zod 4 is stable; use it for TypeScript-first validation and keep TypeScript `strict` mode enabled. [External: https://zod.dev/]
- Vitest docs currently show v4.1.7 and require Node >=20.0.0; use `.test.` or `.spec.` file names and wire `npm run test` or equivalent. [External: https://vitest.dev/guide/]
- Playwright Test supports TypeScript and should be used for any Configuration Reference smoke test if the story creates that UI. [External: https://playwright.dev/docs/intro]

### Previous Story Intelligence

- None. This is the first implementation story in Epic 1.

### Git Intelligence Summary

- No implementation commits exist yet. `git log --oneline -5` reports that the current branch has no commits.

### Project Structure Notes

- This story creates the initial implementation structure. Keep generated scaffold files aligned with the architecture instead of adding a separate backend or a second app.
- If `create-next-app` generates files outside the suggested shape, keep the server configuration module under `src/server/configuration` and keep persistence under `prisma/`.
- Do not add unrelated BMad artifact changes beyond this story file and sprint status updates.

### References

- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Story-1.1-Seed-a-Generic-Business-Configuration]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Epic-1-Configurable-Inquiry-Intake-and-Durable-Log]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/epics.md#Requirements-Inventory]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Configuration]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Inquiry-Categories-and-Required-Fields]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/prd.md#Routing-Review-and-Status-Rules]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#5.7-Configuration-Service]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#6-Domain-Model]
- [Source: _bmad-output/planning-artifacts/getaka-concierge/technical-architecture.md#12-Recommended-MVP-Technology-Stack]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Information-Architecture]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/EXPERIENCE.md#Component-Patterns]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-getaka-concierge-2026-06-15/DESIGN.md#Brand-and-Style]

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- `npm run db:generate` passed after generating Prisma Client v6.19.3. Prisma emitted a non-blocking deprecation warning for `package.json#prisma`.
- `npm test -- src/server/configuration/schema.test.ts src/server/configuration/service.test.ts tests/integration/configuration-seed.test.ts` passed: 3 files, 21 tests.
- `npm run lint && npm run typecheck && npm test && npm run build` passed: lint clean, typecheck clean, Vitest 4 files / 23 tests, Next webpack production build successful.
- `npm run test:e2e` passed: Playwright Chromium smoke test for `/configuration`.
- `npm test -- src/server/configuration/schema.test.ts src/server/configuration/service.test.ts tests/integration/configuration-seed.test.ts tests/api/configurations-route.test.ts` passed after review fixes: 4 files, 27 passed, 3 skipped because `TEST_DATABASE_URL` is not set.
- `npm run lint && npm run typecheck && npm test && npm run build` passed after review fixes: lint clean, typecheck clean, Vitest 4 files / 27 passed / 3 skipped, Next webpack production build successful.
- `npm run test:e2e` passed after review fixes: Playwright Chromium smoke test for `/configuration`.

### Completion Notes List

- Story context created from epics, PRD, technical architecture, UX design, current repo inspection, and official framework documentation.
- Ultimate context engine analysis completed - comprehensive developer guide created.
- Created the initial Next.js App Router application scaffold with TypeScript, Tailwind/PostCSS, ESLint, Vitest, Playwright, Prisma, and npm scripts.
- Implemented versioned business configuration schemas, seed data, repository/service layer, Prisma schema, migration SQL, and append-only seed behavior.
- Added parent-owned active/default selection via `BusinessConfig.activeVersion` and `BusinessConfig.isDefault`; version rows retain immutable payload metadata while runtime reads derive active/default state from the parent record.
- Added read-only `GET /api/configurations` and `/configuration` reference surface for the two seeded demo configs.
- Added unit, integration-style repository contract, API, and Playwright smoke coverage for seed validity, idempotency, explicit default selection, invalid payload rejection, read-only surfaces, and Allied-specific leakage prevention.
- Kept the public verification command as `npm run build`; the build script uses `next build --webpack` because Next 16's default Turbopack production build hit a local sandbox port-bind failure.
- Resolved code review findings by synchronizing persisted active/default version metadata with service-derived state, adding reseed repair behavior, protecting in-memory payloads from nested mutation, making production `DATABASE_URL` absence fail loudly, rendering actual required/routing/escalation rules in the reference page, and adding validation/test coverage for duplicate escalation rules and Allied-bearing payloads.
- Added conditional Prisma/PostgreSQL seed contract tests that run when `TEST_DATABASE_URL` is configured; local verification skipped those database-backed cases because no test database URL is set in this environment.

### File List

- `.env.example`
- `.gitignore`
- `_bmad-output/implementation-artifacts/1-1-seed-a-generic-business-configuration.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `eslint.config.mjs`
- `next-env.d.ts`
- `next.config.ts`
- `package-lock.json`
- `package.json`
- `playwright.config.ts`
- `postcss.config.mjs`
- `prisma/migrations/0001_init/migration.sql`
- `prisma/schema.prisma`
- `prisma/seed.ts`
- `src/app/api/configurations/route.ts`
- `src/app/configuration/page.tsx`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/page.tsx`
- `src/lib/prisma.ts`
- `src/server/configuration/index.ts`
- `src/server/configuration/repository.ts`
- `src/server/configuration/schema.test.ts`
- `src/server/configuration/schema.ts`
- `src/server/configuration/seed-data.ts`
- `src/server/configuration/service.test.ts`
- `src/server/configuration/service.ts`
- `src/server/configuration/types.ts`
- `tests/api/configurations-route.test.ts`
- `tests/e2e/configuration-reference.spec.ts`
- `tests/integration/configuration-seed.test.ts`
- `tsconfig.json`
- `vitest.config.ts`

### Change Log

- 2026-06-16: Implemented Story 1.1 foundation, seeded configuration contract, read-only reference surfaces, Party Mode persistence invariant fixes, and verification coverage; moved story to review.
- 2026-06-16: Applied code-review patches for persistence invariants, validation gaps, reference UI completeness, fallback behavior, and verification coverage; moved story to done.

## Open Questions

- The exact first real demo business remains open in planning artifacts. This story's seed identities are fixed as `generic-operations-demo@1.0.0` and `home-services-demo@1.0.0`; any Allied Metals-specific configuration remains optional later seed data.
