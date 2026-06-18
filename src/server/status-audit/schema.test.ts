import { describe, expect, it } from "vitest";
import {
  createInquiryEventRepositoryInputSchema,
  duplicateDetectedEventMetadataSchema,
  duplicateSuspectedEventMetadataSchema,
  inquiryCreatedEventMetadataSchema,
  inquiryEventActorTypeSchema,
  inquiryEventRecordSchema,
  inquiryEventTypeSchema,
  messageReceivedEventMetadataSchema
} from "./schema";

describe("inquiry event schema", () => {
  it("defines the foundational event and actor contracts", () => {
    expect(inquiryEventTypeSchema.options).toEqual([
      "message_received",
      "inquiry_created",
      "duplicate_detected",
      "duplicate_suspected"
    ]);
    expect(inquiryEventActorTypeSchema.options).toEqual(["staff", "system", "channel"]);
  });

  it("validates message metadata without duplicating message text", () => {
    const metadata = messageReceivedEventMetadataSchema.parse({
      channel: "demo",
      channelMessageId: null,
      senderIdentifierPresent: true,
      senderNamePresent: false,
      receivedAt: "2026-06-18T01:30:00.000Z",
      normalizedMessageHash:
        "3b45c9b96752a7b82a54e8b7a1219f29ef66cc8da77ef8a217eb1f608eaa6d91",
      attachmentReferenceCount: 2,
      attachmentReferenceTypes: ["photo", "document"]
    });

    expect(metadata.attachmentReferenceTypes).toEqual(["photo", "document"]);
    expect(() =>
      messageReceivedEventMetadataSchema.parse({
        ...metadata,
        attachmentReferenceCount: 1
      })
    ).toThrow();
    expect(() =>
      messageReceivedEventMetadataSchema.parse({
        ...metadata,
        originalMessage: "Do not copy sensitive message text"
      })
    ).toThrow();
  });

  it("validates event records against existing inbound source values", () => {
    const event = inquiryEventRecordSchema.parse({
      id: "event-1",
      inquiryId: "inquiry-1",
      eventType: "inquiry_created",
      source: "manual_entry",
      actorType: "staff",
      actorId: null,
      businessConfigVersionId: "config-version-1",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      metadata: inquiryCreatedEventMetadataSchema.parse({
        inquiryId: "inquiry-1",
        status: "New",
        processingStatus: "Pending",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        source: "manual_entry",
        channel: "demo"
      }),
      occurredAt: new Date("2026-06-18T01:30:00.001Z"),
      createdAt: new Date("2026-06-18T01:30:00.001Z")
    });

    expect(event.source).toBe("manual_entry");
    expect(() =>
      createInquiryEventRepositoryInputSchema.parse({
        ...event,
        source: "event_only"
      })
    ).toThrow();

    expect(() =>
      createInquiryEventRepositoryInputSchema.parse({
        ...event,
        id: undefined,
        inquiryId: null,
        createdAt: undefined
      })
    ).toThrow();
  });

  it("keeps duplicate metadata structured for later audit", () => {
    expect(
      duplicateDetectedEventMetadataSchema.parse({
        disposition: "existing_returned",
        matchType: "channel_message_id",
        matchedInquiryId: "inquiry-1",
        channel: "messenger",
        channelMessageId: "mid-1",
        matchedOn: ["channel", "channel_message_id"],
        checkedAt: "2026-06-18T01:30:00.000Z",
        actorType: "channel"
      })
    ).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedOn: ["channel", "channel_message_id"]
    });
    expect(
      duplicateSuspectedEventMetadataSchema.parse({
        disposition: "duplicate_candidate_created",
        matchType: "sender_normalized_message_window",
        candidateInquiryId: "inquiry-2",
        matchedInquiryId: "inquiry-1",
        reason: "duplicate_suspected",
        windowMs: 86_400_000,
        channel: "demo",
        matchedOn: [
          "channel",
          "sender_identity",
          "normalized_message_hash",
          "received_at_window"
        ],
        checkedAt: "2026-06-18T01:30:00.000Z",
        actorType: "staff"
      })
    ).toMatchObject({
      disposition: "duplicate_candidate_created",
      channel: "demo"
    });
    expect(() =>
      duplicateDetectedEventMetadataSchema.parse({
        disposition: "existing_returned",
        matchType: "channel_message_id",
        matchedInquiryId: "inquiry-1",
        channel: "messenger",
        channelMessageId: "mid-1",
        matchedOn: ["channel"],
        checkedAt: "2026-06-18T01:30:00.000Z",
        actorType: "channel"
      })
    ).toThrow();
  });
});
