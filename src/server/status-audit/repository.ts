import type { InquiryEvent, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  createInquiryEventRepositoryInputSchema,
  inquiryEventRecordSchema,
  listInquiryEventsFilterSchema,
  type CreateInquiryEventRepositoryInput,
  type InquiryEventRecord,
  type ListInquiryEventsFilter
} from "./schema";
import type { BackendTaggedInquiryEventRepository } from "./types";

export class InMemoryInquiryEventRepository implements BackendTaggedInquiryEventRepository {
  readonly backend = "memory";
  private events: InquiryEventRecord[] = [];
  private nextId = 1;

  async createMany(inputs: CreateInquiryEventRepositoryInput[]) {
    const events = inputs.map((input) => {
      const parsedInput = createInquiryEventRepositoryInputSchema.parse(input);
      const createdAt = parsedInput.createdAt ?? new Date();

      return inquiryEventRecordSchema.parse({
        ...parsedInput,
        id: `event-${this.nextId++}`,
        createdAt
      });
    });

    this.events.push(...events.map(cloneInquiryEvent));
    return events.map(cloneInquiryEvent);
  }

  async list(filter: ListInquiryEventsFilter = {}) {
    const parsedFilter = listInquiryEventsFilterSchema.parse(filter);

    return this.events
      .filter((event) => eventMatchesFilter(event, parsedFilter))
      .sort(compareInquiryEvents)
      .map(cloneInquiryEvent);
  }

  async clear() {
    this.events = [];
    this.nextId = 1;
  }
}

export class PrismaInquiryEventRepository implements BackendTaggedInquiryEventRepository {
  readonly backend = "prisma";

  constructor(private readonly client: PrismaClient) {}

  async createMany(inputs: CreateInquiryEventRepositoryInput[]) {
    const parsedInputs = inputs.map((input) =>
      createInquiryEventRepositoryInputSchema.parse(input)
    );
    const rows = await this.client.$transaction(
      parsedInputs.map((input) =>
        this.client.inquiryEvent.create({
          data: toPrismaInquiryEventCreateData(input)
        })
      )
    );

    return rows.map(materializePrismaInquiryEvent);
  }

  async list(filter: ListInquiryEventsFilter = {}) {
    const parsedFilter = listInquiryEventsFilterSchema.parse(filter);
    const rows = await this.client.inquiryEvent.findMany({
      orderBy: [
        { occurredAt: "asc" },
        { createdAt: "asc" },
        { id: "asc" }
      ],
      where: toPrismaInquiryEventWhere(parsedFilter)
    });

    return rows.map(materializePrismaInquiryEvent);
  }

  async clear() {
    await this.client.inquiryEvent.deleteMany();
  }
}

const globalForInquiryEvents = globalThis as unknown as {
  inquiryEventRepository?: InMemoryInquiryEventRepository;
};

export function getInquiryEventRepository() {
  if (process.env.DATABASE_URL) {
    return new PrismaInquiryEventRepository(prisma);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required for persisted inquiry event access.");
  }

  globalForInquiryEvents.inquiryEventRepository ??= new InMemoryInquiryEventRepository();
  return globalForInquiryEvents.inquiryEventRepository;
}

export function resetFallbackInquiryEventRepositoryForTests() {
  globalForInquiryEvents.inquiryEventRepository = undefined;
}

export function toPrismaInquiryEventCreateData(
  input: CreateInquiryEventRepositoryInput
): Prisma.InquiryEventCreateInput {
  const parsedInput = createInquiryEventRepositoryInputSchema.parse(input);

  return {
    inquiry: parsedInput.inquiryId
      ? {
          connect: { id: parsedInput.inquiryId }
        }
      : undefined,
    eventType: parsedInput.eventType,
    source: parsedInput.source,
    actorType: parsedInput.actorType,
    actorId: parsedInput.actorId,
    businessConfigVersionId: parsedInput.businessConfigVersionId,
    businessConfigKey: parsedInput.businessConfigKey,
    businessConfigVersion: parsedInput.businessConfigVersion,
    metadata: parsedInput.metadata as Prisma.InputJsonValue,
    occurredAt: parsedInput.occurredAt,
    createdAt: parsedInput.createdAt
  };
}

export function materializePrismaInquiryEvent(row: InquiryEvent) {
  return inquiryEventRecordSchema.parse({
    id: row.id,
    inquiryId: row.inquiryId,
    eventType: row.eventType,
    source: row.source,
    actorType: row.actorType,
    actorId: row.actorId,
    businessConfigVersionId: row.businessConfigVersionId,
    businessConfigKey: row.businessConfigKey,
    businessConfigVersion: row.businessConfigVersion,
    metadata: row.metadata,
    occurredAt: row.occurredAt,
    createdAt: row.createdAt
  });
}

function toPrismaInquiryEventWhere(
  filter: ListInquiryEventsFilter
): Prisma.InquiryEventWhereInput {
  return {
    inquiryId: filter.inquiryId,
    eventType: filter.eventType,
    source: filter.source,
    businessConfigKey: filter.businessConfigKey,
    businessConfigVersion: filter.businessConfigVersion
  };
}

function eventMatchesFilter(event: InquiryEventRecord, filter: ListInquiryEventsFilter) {
  return (
    (filter.inquiryId === undefined || event.inquiryId === filter.inquiryId) &&
    (filter.eventType === undefined || event.eventType === filter.eventType) &&
    (filter.source === undefined || event.source === filter.source) &&
    (filter.businessConfigKey === undefined ||
      event.businessConfigKey === filter.businessConfigKey) &&
    (filter.businessConfigVersion === undefined ||
      event.businessConfigVersion === filter.businessConfigVersion)
  );
}

function compareInquiryEvents(left: InquiryEventRecord, right: InquiryEventRecord) {
  const occurredAtDelta = left.occurredAt.getTime() - right.occurredAt.getTime();
  if (occurredAtDelta !== 0) {
    return occurredAtDelta;
  }

  const createdAtDelta = left.createdAt.getTime() - right.createdAt.getTime();
  if (createdAtDelta !== 0) {
    return createdAtDelta;
  }

  return left.id.localeCompare(right.id);
}

function cloneInquiryEvent(event: InquiryEventRecord): InquiryEventRecord {
  return inquiryEventRecordSchema.parse(structuredClone(event));
}
