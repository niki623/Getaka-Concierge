import { describe, expect, it } from "vitest";
import {
  attachmentReferenceInputSchema,
  buildInboundMessageFromCaptureInput,
  inboundMessageSchema,
  normalizeMessageText
} from "./inbound-message";

describe("inbound message normalization", () => {
  it("builds a connector-neutral inbound message from capture input", () => {
    const inboundMessage = buildInboundMessageFromCaptureInput({
      source: "manual_entry",
      channel: "demo",
      channelMessageId: " msg-123 ",
      senderIdentifier: " sender-1 ",
      senderName: " Mara ",
      originalMessage: "  Hi,\r\n\r\nI need   help with a job next week.  ",
      receivedAt: "2026-06-17T08:30:00.000Z",
      attachmentReferences: [
        {
          type: "photo",
          label: " site photo ",
          notes: " customer says photos are available "
        }
      ]
    });

    expect(inboundMessage).toEqual({
      source: "manual_entry",
      channel: "demo",
      channelMessageId: "msg-123",
      senderIdentifier: "sender-1",
      senderName: "Mara",
      originalMessage: "Hi,\r\n\r\nI need   help with a job next week.",
      normalizedMessage: "Hi, I need help with a job next week.",
      receivedAt: new Date("2026-06-17T08:30:00.000Z"),
      attachmentReferences: [
        {
          type: "photo",
          label: "site photo",
          notes: "customer says photos are available"
        }
      ]
    });
  });

  it("normalizes text without changing meaning-bearing content", () => {
    expect(
      normalizeMessageText(
        "  José   NEEDS Quote.\r\nCall +63 917 555 0000 or email A.Buyer@example.com: https://example.com/a?b=1  "
      )
    ).toBe(
      "José NEEDS Quote. Call +63 917 555 0000 or email A.Buyer@example.com: https://example.com/a?b=1"
    );

    expect(normalizeMessageText("Cafe\u0301")).toBe("Café");
  });

  it("accepts current and future-shaped connector-neutral channels", () => {
    const fixtures = [
      ["manual_entry", "demo"],
      ["simulated_sample", "demo"],
      ["messenger_webhook", "messenger"],
      ["viber_adapter", "viber"],
      ["email_adapter", "email"],
      ["website_form", "website_form"],
      ["web_chat", "web_chat"],
      ["phone_call_note", "phone_call_note"]
    ] as const;

    fixtures.forEach(([source, channel]) => {
      expect(
        inboundMessageSchema.parse({
          source,
          channel,
          originalMessage: `Inquiry from ${channel}`,
          normalizedMessage: `Inquiry from ${channel}`,
          receivedAt: new Date("2026-06-17T08:30:00.000Z"),
          attachmentReferences: []
        })
      ).toMatchObject({ source, channel });
    });
  });

  it("rejects invalid attachment and connector payloads", () => {
    expect(() =>
      attachmentReferenceInputSchema.parse({
        type: "bad_type",
        label: "site photo"
      })
    ).toThrow();

    expect(() =>
      attachmentReferenceInputSchema.parse({
        type: "photo",
        label: "a".repeat(241)
      })
    ).toThrow();

    expect(() =>
      attachmentReferenceInputSchema.parse({
        type: "photo",
        externalUrl: "not-a-url"
      })
    ).toThrow();

    expect(attachmentReferenceInputSchema.parse({ type: "photo", externalUrl: "   " })).toEqual({
      type: "photo",
      externalUrl: undefined
    });

    expect(() =>
      inboundMessageSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        normalizedMessage: "Hello",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        attachmentReferences: [
          {
            type: "photo",
            contentProcessed: true
          }
        ]
      })
    ).toThrow();

    expect(() =>
      inboundMessageSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello   THERE",
        normalizedMessage: "hello there",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        attachmentReferences: []
      })
    ).toThrow();

    expect(() =>
      inboundMessageSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        normalizedMessage: "Hello",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        attachmentReferences: Array.from({ length: 11 }, () => ({ type: "photo" }))
      })
    ).toThrow();

    expect(() =>
      inboundMessageSchema.parse({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        normalizedMessage: "Hello",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        rawPayload: { should: "not pass" },
        attachmentReferences: []
      })
    ).toThrow();
  });

  it("keeps Messenger-shaped source/channel pairing strict", () => {
    expect(() =>
      inboundMessageSchema.parse({
        source: "messenger_webhook",
        channel: "demo",
        originalMessage: "Hello",
        normalizedMessage: "Hello",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        attachmentReferences: []
      })
    ).toThrow();
  });
});
