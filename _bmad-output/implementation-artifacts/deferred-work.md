## Deferred from: code review of 1-3-normalize-inbound-message-metadata.md (2026-06-18)

- Add staff access controls before exposing inquiry data: `/api/inquiries` and `/inquiries` remain staff-style surfaces but have no auth boundary in the current MVP slice. This predates Story 1.3 and should be handled with the product's broader auth/access-control story.
- Add request-size and rate-abuse protection around inquiry API: `POST /api/inquiries` still reads JSON before enforcing a payload size or abuse policy. This is a platform hardening concern outside Story 1.3's normalization scope.
- Guard destructive PostgreSQL integration tests against non-test databases: the conditional persistence test deletes inquiry/config rows from `TEST_DATABASE_URL`; add a stronger test-database safety guard before DB-backed tests are used in shared automation.

## Deferred from: code review of 1-4-prevent-duplicate-inquiry-creation.md (2026-06-18)

- Harden migration path for pre-existing duplicate non-empty `channelMessageId` rows before adding/enforcing exact-ID uniqueness. The risk depends on old local or imported data containing duplicate provider IDs; Story 1.4 should not delete or merge those rows implicitly.

## Deferred from: code review of 1-5-record-foundational-inquiry-events.md (2026-06-18)

- Guard destructive PostgreSQL integration cleanup against non-test databases: the conditional persistence tests delete events, attachments, inquiries, config versions, and configs from `TEST_DATABASE_URL`. This predates Story 1.5 as a shared integration-test hygiene risk and should be hardened before DB-backed tests run against shared automation databases.

## Deferred from: code review of 2-2-define-the-ai-qualification-contract.md (2026-06-19)

- Manual qualification audit change metadata still accepts arbitrary previous/new values: `src/server/status-audit/schema.ts` permits unknown previous/new values in the Story 2.1 audit-change envelope. This predates Story 2.2 and should be hardened with the manual qualification audit model.
- Route-decision audit metadata permits contradictory routed/held states: `src/server/status-audit/schema.ts` allows route-decision metadata combinations that do not match the selected route decision. This predates Story 2.2 and should be handled with the canonical routing audit model.

## Deferred from: code review of 2-4-extract-configured-fields-and-detect-missing-information.md (2026-06-19)

- Add staff access controls before exposing proof APIs: `POST /api/inquiries/[inquiryId]/field-extraction` follows the existing unauthenticated proof-route pattern, so handle it with the broader staff auth/access-control story rather than this field-extraction slice.

## Deferred from: code review of 2-5-generate-safe-follow-up-guidance.md (2026-06-20)

- Add staff access controls before exposing proof APIs: `POST /api/inquiries/[inquiryId]/follow-up-guidance` follows the existing unauthenticated proof-route pattern, so handle it with the broader staff auth/access-control story rather than this follow-up-guidance slice.
- Add an audit event source vocabulary for AI adapter events instead of mapping them to manual entry: `eventSourceForCandidateSource` still maps non-test AI qualification candidates to `manual_entry`, which predates Story 2.5 and should be handled with the broader audit provenance model.

## Deferred from: code review of 2-6-apply-deterministic-routing-policy.md (2026-06-21)

- Add staff access controls before exposing proof APIs: `POST /api/inquiries/[inquiryId]/routing-policy` follows the existing unauthenticated proof-route pattern, so handle it with the broader staff auth/access-control story rather than this deterministic-routing slice.

## Deferred from: code review of 2-7-record-qualification-and-routing-events.md (2026-06-22)

- Add staff access controls before exposing proof APIs: `GET /api/inquiries/[inquiryId]/events` follows the existing unauthenticated proof-route pattern, so handle it with the broader staff auth/access-control story rather than this event-history slice.
