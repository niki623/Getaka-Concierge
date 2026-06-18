import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { PrismaInquiryRepository } from "../../src/server/inquiries/repository";
import type { CreateInquiryRepositoryInput } from "../../src/server/inquiries/schema";
import { createInquiryFromCaptureInput } from "../../src/server/inquiries/service";
import { PrismaInquiryEventRepository } from "../../src/server/status-audit/repository";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeWithPostgres = testDatabaseUrl ? describe : describe.skip;

describeWithPostgres("inquiry Prisma/PostgreSQL persistence contract", () => {
  let prisma: PrismaClient;
  let configRepository: PrismaConfigurationRepository;
  let inquiryRepository: PrismaInquiryRepository;
  let eventRepository: PrismaInquiryEventRepository;

  beforeAll(() => {
    prisma = new PrismaClient({
      datasources: {
        db: {
          url: testDatabaseUrl ?? ""
        }
      }
    });
    configRepository = new PrismaConfigurationRepository(prisma);
    inquiryRepository = new PrismaInquiryRepository(prisma);
    eventRepository = new PrismaInquiryEventRepository(prisma);
  });

  beforeEach(async () => {
    await prisma.inquiryEvent.deleteMany();
    await prisma.attachmentReference.deleteMany();
    await prisma.inquiry.deleteMany();
    await prisma.businessConfigVersion.deleteMany();
    await prisma.businessConfig.deleteMany();
    await seedBusinessConfigurations(configRepository);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("persists inquiry rows with config FK, snapshots, and initial statuses", async () => {
    const result = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need   help next week",
        attachmentReferences: [
          {
            type: "document",
            label: "sketch",
            notes: "customer mentioned a drawing"
          }
        ]
      },
      { inquiryRepository, configRepository, eventRepository }
    );
    const inquiry = result.inquiry;

    const row = await prisma.inquiry.findUniqueOrThrow({
      include: { attachmentReferences: true, businessConfigVersionRef: true },
      where: { id: inquiry.id }
    });

    expect(row.businessConfigVersionId).toBe(inquiry.businessConfigVersionId);
    expect(row.businessConfigVersionRef.businessConfigKey).toBe("generic-operations-demo");
    expect(row.businessConfigKey).toBe("generic-operations-demo");
    expect(row.businessConfigVersion).toBe("1.0.0");
    expect(row.originalMessage).toBe("Need   help next week");
    expect(row.normalizedMessage).toBe("Need help next week");
    expect(row.status).toBe("New");
    expect(row.processingStatus).toBe("Pending");
    expect(row.duplicateCheckStatus).toBe("Unique");
    expect(row.duplicateMatchType).toBeNull();
    expect(row.duplicateMatchedInquiryId).toBeNull();
    expect(row.duplicateReason).toBeNull();
    expect(row.duplicateWindowMs).toBeNull();
    expect(row.attachmentReferences).toEqual([
      expect.objectContaining({
        inquiryId: inquiry.id,
        type: "document",
        label: "sketch",
        notes: "customer mentioned a drawing",
        contentProcessed: false
      })
    ]);
    expect(inquiry.attachmentReferences[0]).toEqual(
      expect.objectContaining({
        type: "document",
        label: "sketch",
        contentProcessed: false
      })
    );

    const eventRows = await prisma.inquiryEvent.findMany({
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      where: { inquiryId: inquiry.id }
    });

    expect(eventRows.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created"
    ]);
    expect(eventRows[0]).toMatchObject({
      inquiryId: inquiry.id,
      source: "manual_entry",
      actorType: "staff",
      actorId: null,
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });
    expect(eventRows[0].occurredAt).toBeInstanceOf(Date);
    expect(eventRows[0].createdAt).toBeInstanceOf(Date);
    expect(eventRows[0].metadata).toMatchObject({
      channel: "demo",
      channelMessageId: null,
      senderIdentifierPresent: false,
      senderNamePresent: true,
      attachmentReferenceCount: 1,
      attachmentReferenceTypes: ["document"]
    });
    expect(eventRows[1]).toMatchObject({
      inquiryId: inquiry.id,
      source: "manual_entry",
      actorType: "staff",
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });
    expect(eventRows[1].occurredAt).toBeInstanceOf(Date);
    expect(eventRows[1].createdAt).toBeInstanceOf(Date);
    expect(eventRows[1].metadata).toMatchObject({
      inquiryId: inquiry.id,
      status: "New",
      processingStatus: "Pending",
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      source: "manual_entry",
      channel: "demo"
    });
  });

  it("persists exact duplicate protection and duplicate candidate metadata", async () => {
    const exactFirst = await createInquiryFromCaptureInput(
      {
        source: "messenger_webhook",
        channel: "messenger",
        senderIdentifier: "psid-123",
        channelMessageId: "mid-persisted-duplicate",
        originalMessage: "Need help with a job next week",
        receivedAt: "2026-06-17T08:30:00.000Z"
      },
      { inquiryRepository, configRepository, eventRepository }
    );
    const exactSecond = await createInquiryFromCaptureInput(
      {
        source: "messenger_webhook",
        channel: "messenger",
        senderIdentifier: "psid-123",
        channelMessageId: "mid-persisted-duplicate",
        originalMessage: "Retried message should not create a row",
        receivedAt: "2026-06-17T08:31:00.000Z"
      },
      { inquiryRepository, configRepository, eventRepository }
    );

    expect(exactSecond.inquiry.id).toBe(exactFirst.inquiry.id);
    expect(exactSecond.duplicate.disposition).toBe("existing_returned");
    expect(await prisma.inquiry.count()).toBe(1);

    const candidateFirst = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need help with a warranty claim",
        receivedAt: "2026-06-17T09:30:00.000Z"
      },
      { inquiryRepository, configRepository, eventRepository }
    );
    const candidateSecond = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderIdentifier: "sender-1",
        originalMessage: "Need   help with a warranty claim",
        receivedAt: "2026-06-17T10:00:00.000Z"
      },
      { inquiryRepository, configRepository, eventRepository }
    );

    const candidateRow = await prisma.inquiry.findUniqueOrThrow({
      where: { id: candidateSecond.inquiry.id }
    });

    expect(candidateSecond.duplicate.disposition).toBe("duplicate_candidate_created");
    expect(candidateRow.duplicateCheckStatus).toBe("DuplicateCandidate");
    expect(candidateRow.duplicateMatchType).toBe("sender_normalized_message_window");
    expect(candidateRow.duplicateMatchedInquiryId).toBe(candidateFirst.inquiry.id);
    expect(candidateRow.duplicateReason).toBe("duplicate_suspected");
    expect(candidateRow.duplicateWindowMs).toBe(86_400_000);

    const exactEvents = await eventRepository.list({ inquiryId: exactFirst.inquiry.id });
    const candidateEvents = await eventRepository.list({ inquiryId: candidateSecond.inquiry.id });

    expect(exactEvents.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "message_received",
      "duplicate_detected"
    ]);
    expect(exactEvents[3]).toMatchObject({
      inquiryId: exactFirst.inquiry.id,
      source: "messenger_webhook",
      actorType: "channel",
      businessConfigVersionId: exactFirst.inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });
    expect(exactEvents[3].occurredAt).toBeInstanceOf(Date);
    expect(exactEvents[3].createdAt).toBeInstanceOf(Date);
    expect(exactEvents[3].metadata).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: exactFirst.inquiry.id,
      channel: "messenger",
      channelMessageId: "mid-persisted-duplicate",
      matchedOn: ["channel", "channel_message_id"],
      actorType: "channel"
    });
    expect(candidateEvents.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "duplicate_suspected"
    ]);
    expect(candidateEvents[2]).toMatchObject({
      inquiryId: candidateSecond.inquiry.id,
      source: "manual_entry",
      actorType: "staff",
      businessConfigVersionId: candidateSecond.inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });
    expect(candidateEvents[2].occurredAt).toBeInstanceOf(Date);
    expect(candidateEvents[2].createdAt).toBeInstanceOf(Date);
    expect(candidateEvents[2].metadata).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchType: "sender_normalized_message_window",
      candidateInquiryId: candidateSecond.inquiry.id,
      matchedInquiryId: candidateFirst.inquiry.id,
      reason: "duplicate_suspected",
      windowMs: 86_400_000,
      channel: "demo",
      matchedOn: [
        "channel",
        "sender_identity",
        "normalized_message_hash",
        "received_at_window"
      ],
      actorType: "staff"
    });
  });

  it("rolls back a new inquiry transaction when required event persistence fails", async () => {
    const configVersion = await configRepository.getVersion(
      "generic-operations-demo",
      "1.0.0"
    );

    await expect(
      inquiryRepository.createWithEvents!(
        buildRepositoryInput(configVersion?.id ?? ""),
        (inquiry) => [
          {
            inquiryId: inquiry.id,
            eventType: "message_received",
            source: "manual_entry",
            actorType: "staff",
            actorId: null,
            businessConfigVersionId: inquiry.businessConfigVersionId,
            businessConfigKey: inquiry.businessConfigKey,
            businessConfigVersion: inquiry.businessConfigVersion,
            metadata: {
              channel: "demo"
            },
            occurredAt: new Date("2026-06-18T01:30:00.000Z"),
            createdAt: new Date("2026-06-18T01:30:00.000Z")
          }
        ]
      )
    ).rejects.toThrow();

    expect(await prisma.inquiry.count()).toBe(0);
    expect(await prisma.inquiryEvent.count()).toBe(0);
  });
});

function buildRepositoryInput(
  businessConfigVersionId: string
): CreateInquiryRepositoryInput {
  return {
    source: "manual_entry",
    channel: "demo",
    channelMessageId: undefined,
    senderIdentifier: undefined,
    senderName: undefined,
    originalMessage: "Need help with a job next week",
    normalizedMessage: "Need help with a job next week",
    receivedAt: new Date("2026-06-18T01:30:00.000Z"),
    attachmentReferences: [],
    businessConfigVersionId,
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    duplicateCheckStatus: "Unique",
    duplicateMatchType: null,
    duplicateMatchedInquiryId: null,
    duplicateReason: null,
    duplicateCheckedAt: new Date("2026-06-18T01:30:00.000Z"),
    duplicateWindowMs: null
  };
}
