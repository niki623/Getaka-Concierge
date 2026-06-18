import { describe, expect, it } from "vitest";
import {
  DUPLICATE_CANDIDATE_WINDOW_MS,
  DUPLICATE_SUSPECTED_REASON,
  getDuplicateSenderKey,
  isDuplicateCandidateMatch,
  isWithinDuplicateWindow
} from "./duplicate-detection";
import type { InquiryRecord } from "./schema";

describe("duplicate detection policy", () => {
  it("defines the MVP duplicate window and seeded reason key", () => {
    expect(DUPLICATE_CANDIDATE_WINDOW_MS).toBe(24 * 60 * 60 * 1000);
    expect(DUPLICATE_SUSPECTED_REASON).toBe("duplicate_suspected");
  });

  it("evaluates received timestamps against the duplicate window inclusively", () => {
    const receivedAt = new Date("2026-06-18T00:00:00.000Z");

    expect(
      isWithinDuplicateWindow(
        receivedAt,
        new Date(receivedAt.getTime() + DUPLICATE_CANDIDATE_WINDOW_MS),
        DUPLICATE_CANDIDATE_WINDOW_MS
      )
    ).toBe(true);
    expect(
      isWithinDuplicateWindow(
        receivedAt,
        new Date(receivedAt.getTime() + DUPLICATE_CANDIDATE_WINDOW_MS + 1),
        DUPLICATE_CANDIDATE_WINDOW_MS
      )
    ).toBe(false);
  });

  it("builds sender match keys without matching missing sender identity", () => {
    expect(
      getDuplicateSenderKey({
        senderIdentifier: " psid-123 ",
        senderName: "Mara"
      })
    ).toEqual({ kind: "senderIdentifier", value: "psid-123" });

    expect(
      getDuplicateSenderKey({
        senderIdentifier: null,
        senderName: "  Mara   Santos  "
      })
    ).toEqual({ kind: "senderName", value: "Mara Santos" });

    expect(
      getDuplicateSenderKey({
        senderIdentifier: null,
        senderName: null
      })
    ).toBeNull();
  });

  it("falls back to normalized sender name when only one side has an identifier", () => {
    expect(
      isDuplicateCandidateMatch(
        {
          channel: "demo",
          normalizedMessage: "Need help next week",
          receivedAt: new Date("2026-06-18T00:00:00.000Z"),
          senderIdentifier: null,
          senderName: "Mara Santos",
          windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
        },
        buildCandidate({
          senderIdentifier: "sender-1",
          senderName: " Mara   Santos "
        })
      )
    ).toBe(true);
  });

  it("uses sender identifiers when both records have them", () => {
    expect(
      isDuplicateCandidateMatch(
        {
          channel: "demo",
          normalizedMessage: "Need help next week",
          receivedAt: new Date("2026-06-18T00:00:00.000Z"),
          senderIdentifier: "sender-2",
          senderName: "Mara Santos",
          windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
        },
        buildCandidate({
          senderIdentifier: "sender-1",
          senderName: "Mara Santos"
        })
      )
    ).toBe(false);
  });

  it("does not use duplicate candidates as the next match target", () => {
    expect(
      isDuplicateCandidateMatch(
        {
          channel: "demo",
          normalizedMessage: "Need help next week",
          receivedAt: new Date("2026-06-18T00:00:00.000Z"),
          senderIdentifier: "sender-1",
          senderName: null,
          windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
        },
        buildCandidate({
          duplicateCheckStatus: "DuplicateCandidate",
          duplicateMatchedInquiryId: "inquiry-original",
          duplicateMatchType: "sender_normalized_message_window",
          duplicateReason: DUPLICATE_SUSPECTED_REASON,
          duplicateWindowMs: DUPLICATE_CANDIDATE_WINDOW_MS
        })
      )
    ).toBe(false);
  });
});

function buildCandidate(overrides: Partial<InquiryRecord> = {}): InquiryRecord {
  const now = new Date("2026-06-18T00:00:00.000Z");

  return {
    id: "inquiry-1",
    businessConfigVersionId: "config-version-1",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    source: "manual_entry",
    channel: "demo",
    channelMessageId: null,
    senderIdentifier: "sender-1",
    senderName: null,
    originalMessage: "Need help next week",
    normalizedMessage: "Need help next week",
    receivedAt: now,
    status: "New",
    processingStatus: "Pending",
    duplicateCheckStatus: "Unique",
    duplicateMatchType: null,
    duplicateMatchedInquiryId: null,
    duplicateReason: null,
    duplicateCheckedAt: now,
    duplicateWindowMs: null,
    createdAt: now,
    updatedAt: now,
    attachmentReferences: [],
    ...overrides
  };
}
