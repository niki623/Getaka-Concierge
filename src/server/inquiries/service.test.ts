import { describe, expect, it } from "vitest";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "../configuration/seed-data";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import { createBusinessConfigVersion, seedBusinessConfigurations } from "../configuration/service";
import {
  DUPLICATE_CANDIDATE_WINDOW_MS,
  type DuplicateCandidateLookupInput
} from "./duplicate-detection";
import { InMemoryInquiryRepository } from "./repository";
import type { CreateInquiryRepositoryInput, InquiryRecord } from "./schema";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRepository
} from "../status-audit/types";
import {
  InquiryConfigurationConflictError,
  InquiryConfigurationNotFoundError,
  createInquiryFromCaptureInput,
  createInquiryFromInboundMessage,
  listInquiries
} from "./service";
import type { InquiryRepository } from "./types";

describe("inquiry service", () => {
  it("creates an inquiry with the active default configuration when no config is supplied", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const eventRepository = new InMemoryInquiryEventRepository();

    const result = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need help with a job next week"
      },
      { inquiryRepository, configRepository, eventRepository }
    );
    const events = await eventRepository.list({ inquiryId: result.inquiry.id });

    expect(result.duplicate).toMatchObject({
      disposition: "created_unique",
      matchType: "none",
      matchedInquiryId: null,
      reason: null,
      windowMs: null
    });
    expect(result.inquiry.status).toBe("New");
    expect(result.inquiry.processingStatus).toBe("Pending");
    expect(result.inquiry.duplicateCheckStatus).toBe("Unique");
    expect(result.inquiry.businessConfigKey).toBe("generic-operations-demo");
    expect(result.inquiry.businessConfigVersion).toBe("1.0.0");
    expect(result.inquiry.businessConfigVersionId).toContain("generic-operations-demo");
    expect(result.inquiry.originalMessage).toBe("Need help with a job next week");
    expect(result.inquiry.normalizedMessage).toBe("Need help with a job next week");
    expect(result.inquiry.attachmentReferences).toEqual([]);
    expect(result.inquiry.receivedAt).toBeInstanceOf(Date);
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created"
    ]);
    expect(events[0]).toMatchObject({
      inquiryId: result.inquiry.id,
      source: "manual_entry",
      actorType: "staff"
    });
    expect(events[0].metadata).toMatchObject({
      channel: "demo",
      channelMessageId: null,
      senderNamePresent: true,
      attachmentReferenceCount: 0
    });
    expect(events[0].metadata).not.toHaveProperty("originalMessage");
    expect(events[0].metadata).not.toHaveProperty("normalizedMessage");
    expect(events[1]).toMatchObject({
      inquiryId: result.inquiry.id,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });
  });

  it("creates equivalent inquiry records from capture input and normalized inbound messages", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };
    const receivedAt = "2026-06-17T08:30:00.000Z";

    const captureResult = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "  Need   help with a job next week  ",
        receivedAt,
        attachmentReferences: [
          {
            type: "photo",
            label: "site image",
            notes: "customer mentioned photos"
          }
        ]
      },
      dependencies
    );
    const inboundResult = await createInquiryFromInboundMessage(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need   help with a different job next week",
        normalizedMessage: "Need help with a different job next week",
        receivedAt: new Date(receivedAt),
        attachmentReferences: [
          {
            type: "photo",
            label: "site image",
            notes: "customer mentioned photos"
          }
        ]
      },
      dependencies
    );

    expect(captureResult.inquiry).toMatchObject({
      businessConfigKey: inboundResult.inquiry.businessConfigKey,
      businessConfigVersion: inboundResult.inquiry.businessConfigVersion,
      source: inboundResult.inquiry.source,
      channel: inboundResult.inquiry.channel,
      senderName: inboundResult.inquiry.senderName,
      originalMessage: "Need   help with a job next week",
      normalizedMessage: "Need help with a job next week",
      status: "New",
      processingStatus: "Pending",
      duplicateCheckStatus: "Unique"
    });
    expect(inboundResult.inquiry.normalizedMessage).toBe(
      "Need help with a different job next week"
    );
    expect(captureResult.inquiry.attachmentReferences).toHaveLength(1);
    expect(inboundResult.inquiry.attachmentReferences).toHaveLength(1);
    expect(captureResult.inquiry.attachmentReferences[0].contentProcessed).toBe(false);
  });

  it("accepts future-shaped normalized sources without connector-specific branching", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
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

    for (const [source, channel] of fixtures) {
      const result = await createInquiryFromInboundMessage(
        {
          source,
          channel,
          originalMessage: `Need help from ${channel}`,
          normalizedMessage: `Need help from ${channel}`,
          receivedAt: new Date("2026-06-17T08:30:00.000Z"),
          attachmentReferences: []
        },
        { inquiryRepository, configRepository }
      );

      expect(result.inquiry.source).toBe(source);
      expect(result.inquiry.channel).toBe(channel);
      expect(result.inquiry.businessConfigKey).toBe("generic-operations-demo");
    }
  });

  it("binds to an explicit active configuration and preserves that snapshot after defaults change", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();

    const result = await createInquiryFromCaptureInput(
      {
        source: "simulated_sample",
        channel: "demo",
        originalMessage: "Need home service",
        businessConfigKey: "home-services-demo",
        businessConfigVersion: "1.0.0"
      },
      { inquiryRepository, configRepository }
    );

    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        businessConfigVersion: "1.1.0",
        isActive: true,
        isDefault: true
      },
      configRepository
    );

    const [storedInquiry] = await listInquiries({ inquiryRepository });

    expect(storedInquiry.id).toBe(result.inquiry.id);
    expect(storedInquiry.businessConfigKey).toBe("home-services-demo");
    expect(storedInquiry.businessConfigVersion).toBe("1.0.0");
    expect(storedInquiry.businessConfigVersionId).toBe(result.inquiry.businessConfigVersionId);
  });

  it("rejects missing, inactive, and absent default configurations deterministically", async () => {
    const seededRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(seededRepository);

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "Hello",
          businessConfigKey: "missing-demo",
          businessConfigVersion: "1.0.0"
        },
        { inquiryRepository: new InMemoryInquiryRepository(), configRepository: seededRepository }
      )
    ).rejects.toBeInstanceOf(InquiryConfigurationNotFoundError);

    const inactiveRepository = new InMemoryConfigurationRepository();
    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        isActive: false,
        isDefault: false
      },
      inactiveRepository
    );

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "Hello",
          businessConfigKey: "generic-operations-demo",
          businessConfigVersion: "1.0.0"
        },
        { inquiryRepository: new InMemoryInquiryRepository(), configRepository: inactiveRepository }
      )
    ).rejects.toBeInstanceOf(InquiryConfigurationConflictError);

    const noDefaultRepository = new InMemoryConfigurationRepository();
    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        isActive: true,
        isDefault: false
      },
      noDefaultRepository
    );

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "Hello"
        },
        { inquiryRepository: new InMemoryInquiryRepository(), configRepository: noDefaultRepository }
      )
    ).rejects.toBeInstanceOf(InquiryConfigurationConflictError);
  });

  it("does not record events for invalid payloads or configuration failures", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const eventRepository = new InMemoryInquiryEventRepository();

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "   "
        },
        { inquiryRepository, configRepository, eventRepository }
      )
    ).rejects.toThrow("Invalid inquiry capture payload.");

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "Hello",
          businessConfigKey: "missing-demo",
          businessConfigVersion: "1.0.0"
        },
        { inquiryRepository, configRepository, eventRepository }
      )
    ).rejects.toBeInstanceOf(InquiryConfigurationNotFoundError);

    expect(await eventRepository.list()).toHaveLength(0);
    expect(await inquiryRepository.list()).toHaveLength(0);
  });

  it("fails accepted capture attempts when required event persistence fails", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "Need help with a job next week"
        },
        {
          inquiryRepository,
          configRepository,
          eventRepository: new FailingInquiryEventRepository()
        }
      )
    ).rejects.toThrow("Event persistence failed.");

    expect(await inquiryRepository.list()).toHaveLength(0);
  });

  it("lists inquiries newest first by receivedAt with a stable createdAt fallback", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();

    const older = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Older inquiry",
        receivedAt: "2026-06-17T08:00:00.000Z"
      },
      { inquiryRepository, configRepository }
    );
    const newer = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Newer inquiry",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      { inquiryRepository, configRepository }
    );

    await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Same time later create",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      { inquiryRepository, configRepository }
    );

    const inquiries = await listInquiries({ inquiryRepository });

    expect(inquiries.map((inquiry) => inquiry.originalMessage)).toEqual([
      "Same time later create",
      newer.inquiry.originalMessage,
      older.inquiry.originalMessage
    ]);
  });

  it("returns an existing inquiry for repeated channel message ids without creating a second row", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const eventRepository = new InMemoryInquiryEventRepository();
    const inboundMessage = {
      source: "messenger_webhook" as const,
      channel: "messenger" as const,
      channelMessageId: "mid-123",
      senderIdentifier: "psid-123",
      originalMessage: "Need help next week",
      normalizedMessage: "Need help next week",
      receivedAt: new Date("2026-06-17T08:30:00.000Z"),
      attachmentReferences: [
        {
          type: "document" as const,
          label: "drawing",
          notes: "drawing mentioned"
        }
      ]
    };
    const originalInput = structuredClone(inboundMessage);

    const first = await createInquiryFromInboundMessage(inboundMessage, {
      inquiryRepository,
      configRepository,
      eventRepository
    });
    const second = await createInquiryFromInboundMessage(
      {
        ...inboundMessage,
        originalMessage: "Retried payload text should not overwrite",
        normalizedMessage: "Retried payload text should not overwrite"
      },
      { inquiryRepository, configRepository, eventRepository }
    );

    inboundMessage.attachmentReferences[0].label = "mutated after save";
    const [storedFirst] = await listInquiries({ inquiryRepository });
    const events = await eventRepository.list({ inquiryId: first.inquiry.id });

    expect(first.duplicate.disposition).toBe("created_unique");
    expect(second.duplicate).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: first.inquiry.id,
      reason: null,
      windowMs: null
    });
    expect(second.inquiry.id).toBe(first.inquiry.id);
    expect(second.inquiry.originalMessage).toBe("Need help next week");
    expect(storedFirst.attachmentReferences[0].label).toBe("drawing");
    expect(originalInput.attachmentReferences[0].label).toBe("drawing");
    expect(await listInquiries({ inquiryRepository })).toHaveLength(1);
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "message_received",
      "duplicate_detected"
    ]);
    expect(events.filter((event) => event.eventType === "inquiry_created")).toHaveLength(1);
    expect(events[3].metadata).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: first.inquiry.id,
      channel: "messenger",
      channelMessageId: "mid-123"
    });
  });

  it("returns an existing inquiry when exact-id create loses a unique-constraint race", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new UniqueConstraintRaceInquiryRepository();
    const eventRepository = new InMemoryInquiryEventRepository();

    const result = await createInquiryFromInboundMessage(
      {
        source: "messenger_webhook",
        channel: "messenger",
        channelMessageId: "mid-race-1",
        senderIdentifier: "psid-123",
        originalMessage: "Need help next week",
        normalizedMessage: "Need help next week",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        attachmentReferences: []
      },
      { inquiryRepository, configRepository, eventRepository }
    );
    const events = await eventRepository.list({ inquiryId: result.inquiry.id });

    expect(result.duplicate).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: result.inquiry.id,
      reason: null,
      windowMs: null
    });
    expect(result.inquiry.channelMessageId).toBe("mid-race-1");
    expect(inquiryRepository.createAttempts).toBe(1);
    expect(inquiryRepository.exactLookupAttempts).toBe(2);
    expect(await inquiryRepository.list()).toHaveLength(1);
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "duplicate_detected"
    ]);
    expect(events[1].metadata).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: result.inquiry.id
    });
  });

  it("does not treat unrelated unique-constraint failures as exact duplicate retries", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new OtherUniqueConstraintInquiryRepository();

    await expect(
      createInquiryFromInboundMessage(
        {
          source: "messenger_webhook",
          channel: "messenger",
          channelMessageId: "mid-not-channel-message-conflict",
          senderIdentifier: "psid-123",
          originalMessage: "Need help next week",
          normalizedMessage: "Need help next week",
          receivedAt: new Date("2026-06-17T08:30:00.000Z"),
          attachmentReferences: []
        },
        {
          inquiryRepository,
          configRepository,
          eventRepository: new InMemoryInquiryEventRepository()
        }
      )
    ).rejects.toThrow("Unique constraint failed on unrelated fields");

    expect(inquiryRepository.exactLookupAttempts).toBe(1);
  });

  it("requires rollback support when inquiry and event writes are not atomic", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new NoRollbackInquiryRepository();

    await expect(
      createInquiryFromCaptureInput(
        {
          source: "manual_entry",
          channel: "demo",
          originalMessage: "Need help with a job next week"
        },
        {
          inquiryRepository,
          configRepository,
          eventRepository: new InMemoryInquiryEventRepository()
        }
      )
    ).rejects.toThrow("must support rollback");

    expect(inquiryRepository.createAttempts).toBe(0);
  });

  it("keeps new stable channel message ids unique even when sender and content match", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };

    const first = await createInquiryFromInboundMessage(
      {
        source: "messenger_webhook",
        channel: "messenger",
        channelMessageId: "mid-stable-1",
        senderIdentifier: "psid-123",
        originalMessage: "Need help next week",
        normalizedMessage: "Need help next week",
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        attachmentReferences: []
      },
      dependencies
    );
    const second = await createInquiryFromInboundMessage(
      {
        source: "messenger_webhook",
        channel: "messenger",
        channelMessageId: "mid-stable-2",
        senderIdentifier: "psid-123",
        originalMessage: "Need help next week",
        normalizedMessage: "Need help next week",
        receivedAt: new Date("2026-06-17T09:00:00.000Z"),
        attachmentReferences: []
      },
      dependencies
    );

    expect(first.duplicate.disposition).toBe("created_unique");
    expect(second.duplicate.disposition).toBe("created_unique");
    expect(second.inquiry.duplicateCheckStatus).toBe("Unique");
    expect(await listInquiries({ inquiryRepository })).toHaveLength(2);
  });

  it("does not create duplicate rows for concurrent exact-id submissions in memory", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const inboundMessage = {
      source: "messenger_webhook" as const,
      channel: "messenger" as const,
      channelMessageId: "mid-concurrent-1",
      senderIdentifier: "psid-123",
      originalMessage: "Need help next week",
      normalizedMessage: "Need help next week",
      receivedAt: new Date("2026-06-17T08:30:00.000Z"),
      attachmentReferences: []
    };

    const results = await Promise.all([
      createInquiryFromInboundMessage(inboundMessage, { inquiryRepository, configRepository }),
      createInquiryFromInboundMessage(inboundMessage, { inquiryRepository, configRepository })
    ]);
    const dispositions = results
      .map((result) => result.duplicate.disposition)
      .sort();

    expect(dispositions).toEqual(["created_unique", "existing_returned"]);
    expect(results[0].inquiry.id).toBe(results[1].inquiry.id);
    expect(await listInquiries({ inquiryRepository })).toHaveLength(1);
  });

  it("creates a linked duplicate candidate for no-id retries inside the duplicate window", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const eventRepository = new InMemoryInquiryEventRepository();
    const dependencies = { inquiryRepository, configRepository, eventRepository };

    const first = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need   help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      dependencies
    );
    const second = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      dependencies
    );

    expect(second.duplicate).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchType: "sender_normalized_message_window",
      matchedInquiryId: first.inquiry.id,
      reason: "duplicate_suspected",
      windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
    });
    expect(second.inquiry.id).not.toBe(first.inquiry.id);
    expect(second.inquiry.duplicateCheckStatus).toBe("DuplicateCandidate");
    expect(second.inquiry.duplicateMatchedInquiryId).toBe(first.inquiry.id);
    expect(second.inquiry.duplicateReason).toBe("duplicate_suspected");
    expect(await listInquiries({ inquiryRepository })).toHaveLength(2);
    expect(
      (await eventRepository.list({ inquiryId: second.inquiry.id })).map(
        (event) => event.eventType
      )
    ).toEqual(["message_received", "inquiry_created", "duplicate_suspected"]);
    expect(
      (await eventRepository.list({
        inquiryId: second.inquiry.id,
        eventType: "duplicate_suspected"
      }))[0].metadata
    ).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchType: "sender_normalized_message_window",
      candidateInquiryId: second.inquiry.id,
      matchedInquiryId: first.inquiry.id,
      reason: "duplicate_suspected",
      windowMs: DUPLICATE_CANDIDATE_WINDOW_MS,
      channel: "demo",
      matchedOn: [
        "channel",
        "sender_identity",
        "normalized_message_hash",
        "received_at_window"
      ]
    });
  });

  it("links no-id retries by normalized sender name when only one record has an identifier", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };

    const first = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        senderName: "Mara Santos",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      dependencies
    );
    const second = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: " Mara   Santos ",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      dependencies
    );

    expect(second.duplicate).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchedInquiryId: first.inquiry.id
    });
    expect(second.inquiry.duplicateMatchedInquiryId).toBe(first.inquiry.id);
  });

  it("links repeated no-id duplicate candidates back to the original inquiry", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };

    const first = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      dependencies
    );
    const second = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      dependencies
    );
    const third = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T09:30:00.000Z"
      },
      dependencies
    );

    expect(second.inquiry.duplicateMatchedInquiryId).toBe(first.inquiry.id);
    expect(third.duplicate).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchedInquiryId: first.inquiry.id
    });
    expect(third.inquiry.duplicateMatchedInquiryId).toBe(first.inquiry.id);
  });

  it("does not flag same content outside the duplicate window", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };

    await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      dependencies
    );
    const outsideWindow = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a job next week",
        receivedAt: new Date(
          new Date("2026-06-17T08:30:00.000Z").getTime() +
            DUPLICATE_CANDIDATE_WINDOW_MS +
            1
        )
      },
      dependencies
    );

    expect(outsideWindow.duplicate.disposition).toBe("created_unique");
    expect(outsideWindow.inquiry.duplicateCheckStatus).toBe("Unique");
  });

  it("does not flag same content without sender identity", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };

    await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      dependencies
    );
    const second = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      dependencies
    );

    expect(second.duplicate.disposition).toBe("created_unique");
    expect(second.inquiry.duplicateMatchedInquiryId).toBeNull();
  });

  it("does not suppress materially different content from the same sender", async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const inquiryRepository = new InMemoryInquiryRepository();
    const dependencies = { inquiryRepository, configRepository };

    await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara Santos",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      dependencies
    );
    const second = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: " Mara   Santos ",
        originalMessage: "Need help with a warranty claim tomorrow",
        receivedAt: "2026-06-17T09:00:00.000Z"
      },
      dependencies
    );

    expect(second.duplicate.disposition).toBe("created_unique");
    expect(second.inquiry.originalMessage).toBe("Need help with a warranty claim tomorrow");
  });
});

class UniqueConstraintRaceInquiryRepository implements InquiryRepository {
  private readonly backingRepository = new InMemoryInquiryRepository();
  createAttempts = 0;
  exactLookupAttempts = 0;

  async create(input: CreateInquiryRepositoryInput): Promise<InquiryRecord> {
    this.createAttempts += 1;
    await this.backingRepository.create(input);
    throw Object.assign(new Error("Unique constraint failed on the fields: (`channel`,`channelMessageId`)"), {
      code: "P2002",
      meta: { target: ["channel", "channelMessageId"] }
    });
  }

  async findByChannelMessageId(channel: string, channelMessageId: string) {
    this.exactLookupAttempts += 1;

    if (this.exactLookupAttempts === 1) {
      return null;
    }

    return this.backingRepository.findByChannelMessageId(channel, channelMessageId);
  }

  async findById(inquiryId: string) {
    return this.backingRepository.findById(inquiryId);
  }

  async findDuplicateCandidate(input: DuplicateCandidateLookupInput) {
    return this.backingRepository.findDuplicateCandidate(input);
  }

  async updateStatus(inquiryId: string, status: InquiryRecord["status"]) {
    return this.backingRepository.updateStatus(inquiryId, status);
  }

  async list() {
    return this.backingRepository.list();
  }

  async deleteById(inquiryId: string) {
    await this.backingRepository.deleteById(inquiryId);
  }

  async clear() {
    await this.backingRepository.clear();
  }
}

class OtherUniqueConstraintInquiryRepository implements InquiryRepository {
  exactLookupAttempts = 0;

  async create(_input: CreateInquiryRepositoryInput): Promise<InquiryRecord> {
    throw Object.assign(new Error("Unique constraint failed on unrelated fields"), {
      code: "P2002",
      meta: { target: ["businessConfigKey", "businessConfigVersion"] }
    });
  }

  async findByChannelMessageId(_channel: string, _channelMessageId: string) {
    this.exactLookupAttempts += 1;
    return null;
  }

  async findById(_inquiryId: string) {
    return null;
  }

  async findDuplicateCandidate(_input: DuplicateCandidateLookupInput) {
    return null;
  }

  async updateStatus(_inquiryId: string, _status: InquiryRecord["status"]): Promise<InquiryRecord> {
    throw new Error("Cannot update status on failing repository.");
  }

  async list() {
    return [];
  }

  async deleteById(_inquiryId: string) {}
}

class NoRollbackInquiryRepository implements InquiryRepository {
  private readonly backingRepository = new InMemoryInquiryRepository();
  createAttempts = 0;

  async create(input: CreateInquiryRepositoryInput): Promise<InquiryRecord> {
    this.createAttempts += 1;
    return this.backingRepository.create(input);
  }

  async findByChannelMessageId(channel: string, channelMessageId: string) {
    return this.backingRepository.findByChannelMessageId(channel, channelMessageId);
  }

  async findById(inquiryId: string) {
    return this.backingRepository.findById(inquiryId);
  }

  async findDuplicateCandidate(input: DuplicateCandidateLookupInput) {
    return this.backingRepository.findDuplicateCandidate(input);
  }

  async updateStatus(inquiryId: string, status: InquiryRecord["status"]) {
    return this.backingRepository.updateStatus(inquiryId, status);
  }

  async list() {
    return this.backingRepository.list();
  }
}

class FailingInquiryEventRepository implements InquiryEventRepository {
  async createMany(_inputs: CreateInquiryEventRepositoryInput[]): Promise<never> {
    throw new Error("Event persistence failed.");
  }

  async list() {
    return [];
  }
}
