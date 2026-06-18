import { describe, expect, it } from "vitest";
import {
  captureInquiryInputSchema,
  duplicateCheckStatusSchema,
  duplicateDispositionSchema,
  duplicateMatchTypeSchema,
  inquiryProcessingStatusSchema,
  inquiryRecordSchema,
  inquiryStatusSchema
} from "./schema";

describe("inquiry schemas", () => {
  it("normalizes a valid manual capture payload", () => {
    const parsed = captureInquiryInputSchema.parse({
      source: "manual_entry",
      channel: "demo",
      channelMessageId: " msg-123 ",
      senderIdentifier: " sender-1 ",
      senderName: " Mara ",
      originalMessage: "  Hi, can someone help me with a job next week?  ",
      receivedAt: "2026-06-17T08:30:00.000Z"
    });

    expect(parsed).toEqual({
      source: "manual_entry",
      channel: "demo",
      channelMessageId: "msg-123",
      senderIdentifier: "sender-1",
      senderName: "Mara",
      originalMessage: "Hi, can someone help me with a job next week?",
      receivedAt: new Date("2026-06-17T08:30:00.000Z")
    });
  });

  it("supports the Messenger-shaped source without requiring production webhook metadata", () => {
    const parsed = captureInquiryInputSchema.parse({
      source: "messenger_webhook",
      channel: "messenger",
      senderIdentifier: "psid-123",
      originalMessage: "Do you install next week?"
    });

    expect(parsed.source).toBe("messenger_webhook");
    expect(parsed.channel).toBe("messenger");
    expect("rawPayload" in parsed).toBe(false);
  });

  it("rejects invalid capture payloads and oversized optional fields", () => {
    expect(() =>
      captureInquiryInputSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "   "
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "bad_source",
        channel: "demo",
        originalMessage: "Hello"
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "manual_entry",
        channel: "bad_channel",
        originalMessage: "Hello"
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "manual_entry",
        channel: "demo",
        rawPayload: { unexpected: true },
        originalMessage: "Hello"
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "messenger_webhook",
        channel: "demo",
        originalMessage: "Hello"
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        receivedAt: "not-a-date"
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "a".repeat(5001)
      })
    ).toThrow();

    expect(() =>
      captureInquiryInputSchema.parse({
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "a".repeat(161),
        originalMessage: "Hello"
      })
    ).toThrow();
  });

  it("keeps lifecycle and processing statuses distinct", () => {
    expect(inquiryStatusSchema.parse("New")).toBe("New");
    expect(inquiryProcessingStatusSchema.parse("Pending")).toBe("Pending");
    expect(() => inquiryStatusSchema.parse("Pending")).toThrow();
    expect(() => inquiryProcessingStatusSchema.parse("New")).toThrow();
  });

  it("validates duplicate result and stored metadata values", () => {
    expect(duplicateCheckStatusSchema.parse("Unique")).toBe("Unique");
    expect(duplicateCheckStatusSchema.parse("DuplicateCandidate")).toBe("DuplicateCandidate");
    expect(duplicateDispositionSchema.parse("created_unique")).toBe("created_unique");
    expect(duplicateDispositionSchema.parse("existing_returned")).toBe("existing_returned");
    expect(duplicateDispositionSchema.parse("duplicate_candidate_created")).toBe(
      "duplicate_candidate_created"
    );
    expect(duplicateMatchTypeSchema.parse("none")).toBe("none");
    expect(duplicateMatchTypeSchema.parse("channel_message_id")).toBe("channel_message_id");
    expect(duplicateMatchTypeSchema.parse("sender_normalized_message_window")).toBe(
      "sender_normalized_message_window"
    );
    expect(() => duplicateCheckStatusSchema.parse("DuplicateFound")).toThrow();
  });

  it("validates the stored inquiry output shape", () => {
    const record = inquiryRecordSchema.parse({
      id: "inq-1",
      businessConfigVersionId: "cfg-version-1",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      source: "simulated_sample",
      channel: "demo",
      channelMessageId: null,
      senderIdentifier: "sample-sender",
      senderName: null,
      originalMessage: "Need a quote next week",
      normalizedMessage: "Need a quote next week",
      receivedAt: new Date("2026-06-17T08:30:00.000Z"),
      status: "New",
      processingStatus: "Pending",
      duplicateCheckStatus: "DuplicateCandidate",
      duplicateMatchType: "sender_normalized_message_window",
      duplicateMatchedInquiryId: "inq-0",
      duplicateReason: "duplicate_suspected",
      duplicateCheckedAt: new Date("2026-06-17T08:31:00.000Z"),
      duplicateWindowMs: 86_400_000,
      createdAt: new Date("2026-06-17T08:31:00.000Z"),
      updatedAt: new Date("2026-06-17T08:31:00.000Z"),
      attachmentReferences: []
    });

    expect(record.businessConfigKey).toBe("generic-operations-demo");
    expect(record.status).toBe("New");
    expect(record.processingStatus).toBe("Pending");
    expect(record.duplicateCheckStatus).toBe("DuplicateCandidate");
    expect(record.duplicateMatchedInquiryId).toBe("inq-0");
  });
});
