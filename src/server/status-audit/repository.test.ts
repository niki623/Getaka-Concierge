import { describe, expect, it } from "vitest";
import { InMemoryInquiryEventRepository } from "./repository";
import type { CreateInquiryEventRepositoryInput } from "./types";

describe("InMemoryInquiryEventRepository", () => {
  it("lists filtered events in stable event order and returns defensive clones", async () => {
    const repository = new InMemoryInquiryEventRepository();
    const first = buildEvent({
      eventType: "message_received",
      occurredAt: new Date("2026-06-18T01:30:00.000Z"),
      createdAt: new Date("2026-06-18T01:30:00.000Z")
    });
    const second = buildEvent({
      eventType: "inquiry_created",
      occurredAt: new Date("2026-06-18T01:30:00.001Z"),
      createdAt: new Date("2026-06-18T01:30:00.001Z")
    });

    await repository.createMany([second, first]);

    const events = await repository.list({ inquiryId: "inquiry-1" });
    events[0].metadata.mutated = true;
    events[0].occurredAt.setFullYear(2030);

    const reread = await repository.list({
      inquiryId: "inquiry-1",
      source: "manual_entry",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });

    expect(reread.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created"
    ]);
    expect(reread[0].metadata).not.toHaveProperty("mutated");
    expect(reread[0].occurredAt.toISOString()).toBe("2026-06-18T01:30:00.000Z");
  });
});

function buildEvent(
  overrides: Partial<CreateInquiryEventRepositoryInput> = {}
): CreateInquiryEventRepositoryInput {
  const eventType = overrides.eventType ?? "message_received";

  return {
    inquiryId: "inquiry-1",
    eventType,
    source: "manual_entry",
    actorType: "staff",
    actorId: null,
    businessConfigVersionId: "config-version-1",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    metadata:
      eventType === "inquiry_created"
        ? {
            inquiryId: "inquiry-1",
            status: "New",
            processingStatus: "Pending",
            businessConfigVersionId: "config-version-1",
            businessConfigKey: "generic-operations-demo",
            businessConfigVersion: "1.0.0",
            source: "manual_entry",
            channel: "demo"
          }
        : {
            channel: "demo",
            channelMessageId: null,
            senderIdentifierPresent: false,
            senderNamePresent: true,
            receivedAt: "2026-06-18T01:30:00.000Z",
            normalizedMessageHash:
              "3b45c9b96752a7b82a54e8b7a1219f29ef66cc8da77ef8a217eb1f608eaa6d91",
            attachmentReferenceCount: 0,
            attachmentReferenceTypes: []
          },
    occurredAt: new Date("2026-06-18T01:30:00.000Z"),
    createdAt: new Date("2026-06-18T01:30:00.000Z"),
    ...overrides
  };
}
