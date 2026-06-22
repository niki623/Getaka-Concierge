import type { AttachmentReference, Inquiry, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getDuplicateWindowBounds,
  isDuplicateCandidateMatch,
  type DuplicateCandidateLookupInput
} from "./duplicate-detection";
import { inquiryRecordSchema, type CreateInquiryRepositoryInput, type InquiryRecord } from "./schema";
import type { InquiryRepository } from "./types";
import {
  materializePrismaInquiryEvent,
  toPrismaInquiryEventCreateData
} from "../status-audit/repository";

export const INQUIRY_LIST_LIMIT = 100;

export class InMemoryInquiryRepository implements InquiryRepository {
  private inquiries: InquiryRecord[] = [];
  private nextId = 1;
  private nextAttachmentId = 1;

  async create(input: CreateInquiryRepositoryInput) {
    if (
      input.channelMessageId &&
      this.inquiries.some(
        (inquiry) =>
          inquiry.channel === input.channel && inquiry.channelMessageId === input.channelMessageId
      )
    ) {
      throw createChannelMessageIdUniqueConstraintError();
    }

    const now = new Date();
    const inquiryId = `inquiry-${this.nextId++}`;
    const inquiry = inquiryRecordSchema.parse({
      id: inquiryId,
      businessConfigVersionId: input.businessConfigVersionId,
      businessConfigKey: input.businessConfigKey,
      businessConfigVersion: input.businessConfigVersion,
      source: input.source,
      channel: input.channel,
      channelMessageId: input.channelMessageId ?? null,
      senderIdentifier: input.senderIdentifier ?? null,
      senderName: input.senderName ?? null,
      originalMessage: input.originalMessage,
      normalizedMessage: input.normalizedMessage,
      receivedAt: input.receivedAt,
      status: "New",
      processingStatus: "Pending",
      duplicateCheckStatus: input.duplicateCheckStatus,
      duplicateMatchType: input.duplicateMatchType,
      duplicateMatchedInquiryId: input.duplicateMatchedInquiryId,
      duplicateReason: input.duplicateReason,
      duplicateCheckedAt: input.duplicateCheckedAt,
      duplicateWindowMs: input.duplicateWindowMs,
      createdAt: now,
      updatedAt: now,
      attachmentReferences: input.attachmentReferences.map((reference) => ({
        id: `attachment-${this.nextAttachmentId++}`,
        inquiryId,
        type: reference.type,
        label: reference.label ?? undefined,
        externalUrl: reference.externalUrl ?? undefined,
        notes: reference.notes ?? undefined,
        contentProcessed: false,
        createdAt: now
      }))
    });

    this.inquiries.push(cloneInquiry(inquiry));
    return cloneInquiry(inquiry);
  }

  async findByChannelMessageId(channel: string, channelMessageId: string) {
    if (!channelMessageId) {
      return null;
    }

    const inquiry = this.inquiries.find(
      (storedInquiry) =>
        storedInquiry.channel === channel && storedInquiry.channelMessageId === channelMessageId
    );

    return inquiry ? cloneInquiry(inquiry) : null;
  }

  async findById(inquiryId: string) {
    const inquiry = this.inquiries.find((storedInquiry) => storedInquiry.id === inquiryId);

    return inquiry ? cloneInquiry(inquiry) : null;
  }

  async findDuplicateCandidate(input: DuplicateCandidateLookupInput) {
    const candidate = this.inquiries
      .filter((inquiry) => isDuplicateCandidateMatch(input, inquiry))
      .sort((left, right) => compareDuplicateCandidates(input.receivedAt, left, right))[0];

    return candidate ? cloneInquiry(candidate) : null;
  }

  async list() {
    return [...this.inquiries]
      .sort(compareInquiriesNewestFirst)
      .slice(0, INQUIRY_LIST_LIMIT)
      .map((inquiry) => cloneInquiry(inquiry));
  }

  async updateStatus(inquiryId: string, status: InquiryRecord["status"]) {
    const index = this.inquiries.findIndex((inquiry) => inquiry.id === inquiryId);

    if (index === -1) {
      throw new Error(`Inquiry not found: ${inquiryId}`);
    }

    const updatedInquiry = inquiryRecordSchema.parse({
      ...this.inquiries[index],
      status,
      updatedAt: new Date()
    });
    this.inquiries[index] = cloneInquiry(updatedInquiry);

    return cloneInquiry(updatedInquiry);
  }

  async deleteById(inquiryId: string) {
    this.inquiries = this.inquiries.filter((inquiry) => inquiry.id !== inquiryId);
  }

  async clear() {
    this.inquiries = [];
    this.nextId = 1;
    this.nextAttachmentId = 1;
  }
}

export class PrismaInquiryRepository implements InquiryRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: CreateInquiryRepositoryInput) {
    const row = await this.client.inquiry.create({
      data: toPrismaInquiryCreateData(input),
      include: { attachmentReferences: { orderBy: { createdAt: "asc" } } }
    });

    return materializePrismaInquiry(row);
  }

  async createWithEvents(
    input: CreateInquiryRepositoryInput,
    buildEvents: Parameters<NonNullable<InquiryRepository["createWithEvents"]>>[1]
  ) {
    return this.client.$transaction(async (transaction) => {
      const row = await transaction.inquiry.create({
        data: toPrismaInquiryCreateData(input),
        include: { attachmentReferences: { orderBy: { createdAt: "asc" } } }
      });
      const inquiry = materializePrismaInquiry(row);
      const eventRows = [];

      for (const eventInput of buildEvents(inquiry)) {
        eventRows.push(
          await transaction.inquiryEvent.create({
            data: toPrismaInquiryEventCreateData(eventInput)
          })
        );
      }

      return {
        inquiry,
        events: eventRows.map(materializePrismaInquiryEvent)
      };
    });
  }

  async findByChannelMessageId(channel: string, channelMessageId: string) {
    if (!channelMessageId) {
      return null;
    }

    const row = await this.client.inquiry.findFirst({
      include: { attachmentReferences: { orderBy: { createdAt: "asc" } } },
      where: { channel, channelMessageId }
    });

    return row ? materializePrismaInquiry(row) : null;
  }

  async findById(inquiryId: string) {
    const row = await this.client.inquiry.findUnique({
      include: { attachmentReferences: { orderBy: { createdAt: "asc" } } },
      where: { id: inquiryId }
    });

    return row ? materializePrismaInquiry(row) : null;
  }

  async findDuplicateCandidate(input: DuplicateCandidateLookupInput) {
    const { earliest, latest } = getDuplicateWindowBounds(input.receivedAt, input.windowMs);
    const matchingCandidates: InquiryRecord[] = [];
    let skip = 0;

    while (true) {
      const rows = await this.client.inquiry.findMany({
        include: { attachmentReferences: { orderBy: { createdAt: "asc" } } },
        orderBy: [
          { receivedAt: "desc" },
          { createdAt: "desc" },
          { id: "desc" }
        ],
        skip,
        take: INQUIRY_LIST_LIMIT,
        where: {
          channel: input.channel,
          normalizedMessage: input.normalizedMessage,
          receivedAt: {
            gte: earliest,
            lte: latest
          },
          status: { not: "Closed" }
        }
      });

      matchingCandidates.push(
        ...rows.map(materializePrismaInquiry).filter((candidate) =>
          isDuplicateCandidateMatch(input, candidate)
        )
      );

      if (rows.length < INQUIRY_LIST_LIMIT) {
        break;
      }

      skip += INQUIRY_LIST_LIMIT;
    }

    return (
      matchingCandidates.sort((left, right) =>
        compareDuplicateCandidates(input.receivedAt, left, right)
      )[0] ??
      null
    );
  }

  async list() {
    const rows = await this.client.inquiry.findMany({
      include: { attachmentReferences: { orderBy: { createdAt: "asc" } } },
      orderBy: [
        { receivedAt: "desc" },
        { createdAt: "desc" },
        { id: "desc" }
      ],
      take: INQUIRY_LIST_LIMIT
    });

    return rows.map(materializePrismaInquiry);
  }

  async updateStatus(inquiryId: string, status: InquiryRecord["status"]) {
    const row = await this.client.inquiry.update({
      data: { status },
      include: { attachmentReferences: { orderBy: { createdAt: "asc" } } },
      where: { id: inquiryId }
    });

    return materializePrismaInquiry(row);
  }

  async deleteById(inquiryId: string) {
    await this.client.inquiry
      .delete({
        where: { id: inquiryId }
      })
      .catch((error: unknown) => {
        if (!isRecordNotFoundError(error)) {
          throw error;
        }
      });
  }
}

const globalForInquiries = globalThis as unknown as {
  inquiryRepository?: InquiryRepository;
};

export function getInquiryRepository(): InquiryRepository {
  if (process.env.DATABASE_URL) {
    return new PrismaInquiryRepository(prisma);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required for persisted inquiry access.");
  }

  globalForInquiries.inquiryRepository ??= new InMemoryInquiryRepository();
  return globalForInquiries.inquiryRepository;
}

export function resetFallbackInquiryRepositoryForTests() {
  globalForInquiries.inquiryRepository = undefined;
}

function materializePrismaInquiry(row: Inquiry & { attachmentReferences?: AttachmentReference[] }) {
  return inquiryRecordSchema.parse({
    id: row.id,
    businessConfigVersionId: row.businessConfigVersionId,
    businessConfigKey: row.businessConfigKey,
    businessConfigVersion: row.businessConfigVersion,
    source: row.source,
    channel: row.channel,
    channelMessageId: row.channelMessageId,
    senderIdentifier: row.senderIdentifier,
    senderName: row.senderName,
    originalMessage: row.originalMessage,
    normalizedMessage: row.normalizedMessage,
    receivedAt: row.receivedAt,
    status: row.status,
    processingStatus: row.processingStatus,
    duplicateCheckStatus: row.duplicateCheckStatus,
    duplicateMatchType: row.duplicateMatchType,
    duplicateMatchedInquiryId: row.duplicateMatchedInquiryId,
    duplicateReason: row.duplicateReason,
    duplicateCheckedAt: row.duplicateCheckedAt,
    duplicateWindowMs: row.duplicateWindowMs,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    attachmentReferences: (row.attachmentReferences ?? []).map((reference) => ({
      id: reference.id,
      inquiryId: reference.inquiryId,
      type: reference.type,
      label: reference.label ?? undefined,
      externalUrl: reference.externalUrl ?? undefined,
      notes: reference.notes ?? undefined,
      contentProcessed: reference.contentProcessed,
      createdAt: reference.createdAt
    }))
  });
}

function toPrismaInquiryCreateData(input: CreateInquiryRepositoryInput) {
  return {
    businessConfigVersionId: input.businessConfigVersionId,
    businessConfigKey: input.businessConfigKey,
    businessConfigVersion: input.businessConfigVersion,
    source: input.source,
    channel: input.channel,
    channelMessageId: input.channelMessageId,
    senderIdentifier: input.senderIdentifier,
    senderName: input.senderName,
    originalMessage: input.originalMessage,
    normalizedMessage: input.normalizedMessage,
    receivedAt: input.receivedAt,
    status: "New",
    processingStatus: "Pending",
    duplicateCheckStatus: input.duplicateCheckStatus,
    duplicateMatchType: input.duplicateMatchType,
    duplicateMatchedInquiryId: input.duplicateMatchedInquiryId,
    duplicateReason: input.duplicateReason,
    duplicateCheckedAt: input.duplicateCheckedAt,
    duplicateWindowMs: input.duplicateWindowMs,
    attachmentReferences: {
      create: input.attachmentReferences.map((reference) => ({
        type: reference.type,
        label: reference.label,
        externalUrl: reference.externalUrl,
        notes: reference.notes,
        contentProcessed: false
      }))
    }
  };
}

function compareInquiriesNewestFirst(left: InquiryRecord, right: InquiryRecord) {
  const receivedAtDelta = right.receivedAt.getTime() - left.receivedAt.getTime();
  if (receivedAtDelta !== 0) {
    return receivedAtDelta;
  }

  const createdAtDelta = right.createdAt.getTime() - left.createdAt.getTime();
  if (createdAtDelta !== 0) {
    return createdAtDelta;
  }

  return right.id.localeCompare(left.id);
}

function compareDuplicateCandidates(receivedAt: Date, left: InquiryRecord, right: InquiryRecord) {
  const leftDistance = Math.abs(receivedAt.getTime() - left.receivedAt.getTime());
  const rightDistance = Math.abs(receivedAt.getTime() - right.receivedAt.getTime());

  if (leftDistance !== rightDistance) {
    return leftDistance - rightDistance;
  }

  return compareInquiriesNewestFirst(left, right);
}

function cloneInquiry(inquiry: InquiryRecord): InquiryRecord {
  return inquiryRecordSchema.parse(structuredClone(inquiry));
}

function createChannelMessageIdUniqueConstraintError() {
  return Object.assign(
    new Error("Unique constraint failed on the fields: (`channel`,`channelMessageId`)"),
    { code: "P2002", meta: { target: ["channel", "channelMessageId"] } }
  );
}

function isRecordNotFoundError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2025"
  );
}
