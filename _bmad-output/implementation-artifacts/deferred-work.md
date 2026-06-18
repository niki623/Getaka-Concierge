## Deferred from: code review of 1-3-normalize-inbound-message-metadata.md (2026-06-18)

- Add staff access controls before exposing inquiry data: `/api/inquiries` and `/inquiries` remain staff-style surfaces but have no auth boundary in the current MVP slice. This predates Story 1.3 and should be handled with the product's broader auth/access-control story.
- Add request-size and rate-abuse protection around inquiry API: `POST /api/inquiries` still reads JSON before enforcing a payload size or abuse policy. This is a platform hardening concern outside Story 1.3's normalization scope.
- Guard destructive PostgreSQL integration tests against non-test databases: the conditional persistence test deletes inquiry/config rows from `TEST_DATABASE_URL`; add a stronger test-database safety guard before DB-backed tests are used in shared automation.

## Deferred from: code review of 1-4-prevent-duplicate-inquiry-creation.md (2026-06-18)

- Harden migration path for pre-existing duplicate non-empty `channelMessageId` rows before adding/enforcing exact-ID uniqueness. The risk depends on old local or imported data containing duplicate provider IDs; Story 1.4 should not delete or merge those rows implicitly.

## Deferred from: code review of 1-5-record-foundational-inquiry-events.md (2026-06-18)

- Guard destructive PostgreSQL integration cleanup against non-test databases: the conditional persistence tests delete events, attachments, inquiries, config versions, and configs from `TEST_DATABASE_URL`. This predates Story 1.5 as a shared integration-test hygiene risk and should be hardened before DB-backed tests run against shared automation databases.
