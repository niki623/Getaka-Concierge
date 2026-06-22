import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aiQualificationResultRecordSchema, type AiQualificationResultRecord } from "./schema";
import type {
  AiQualificationRepository,
  BackendTaggedAiQualificationRepository,
  PersistAiQualificationResultInput,
  SaveAiQualificationWithEventsOptions
} from "./types";
import { AiQualificationExpectedCurrentMismatchError as ExpectedCurrentMismatchError } from "./types";
import { toPrismaInquiryEventCreateData } from "../status-audit/repository";

export class InMemoryAiQualificationRepository implements BackendTaggedAiQualificationRepository {
  readonly backend = "memory";
  private results: AiQualificationResultRecord[] = [];
  private nextId = 1;
  private lastCreatedAtMs = 0;

  async findCurrentByInquiryId(inquiryId: string) {
    const result = this.results
      .filter((storedResult) => storedResult.inquiryId === inquiryId)
      .sort(compareAiQualificationResults)
      .at(-1);

    return result ? cloneAiQualificationResult(result) : null;
  }

  async listByInquiryId(inquiryId: string) {
    return this.results
      .filter((storedResult) => storedResult.inquiryId === inquiryId)
      .sort(compareAiQualificationResults)
      .map(cloneAiQualificationResult);
  }

  async saveResult(input: PersistAiQualificationResultInput) {
    const now = this.nextCreatedAt();
    const result = aiQualificationResultRecordSchema.parse({
      ...input,
      id: input.id ?? `ai-qualification-${this.nextId++}`,
      createdAt: now,
      updatedAt: now
    });

    this.results.push(cloneAiQualificationResult(result));
    return cloneAiQualificationResult(result);
  }

  async saveResultWithEvents(
    input: PersistAiQualificationResultInput,
    options: SaveAiQualificationWithEventsOptions
  ) {
    const previousResults = [...this.results];
    const previousInquiry = await options.inquiryRepository.findById(input.inquiryId);

    try {
      this.requireExpectedCurrentResult(input.inquiryId, options.expectedCurrentResultId);
      const result = await this.saveResult(input);
      let statusWasUpdated = false;

      if (options.status && (await shouldApplyReviewStatusUpdate(options, input.inquiryId))) {
        await options.inquiryRepository.updateStatus(input.inquiryId, options.status);
        statusWasUpdated = true;
      }

      await options.eventRepository.createMany(
        eventsForAppliedStatusUpdate(options.events, Boolean(options.status), statusWasUpdated)
      );
      return result;
    } catch (error) {
      this.results = previousResults;

      if (previousInquiry) {
        await options.inquiryRepository.updateStatus(input.inquiryId, previousInquiry.status);
      }

      throw error;
    }
  }

  async deleteByInquiryId(inquiryId: string) {
    this.results = this.results.filter((result) => result.inquiryId !== inquiryId);
  }

  async clear() {
    this.results = [];
    this.nextId = 1;
    this.lastCreatedAtMs = 0;
  }

  private nextCreatedAt() {
    const now = Date.now();
    this.lastCreatedAtMs = Math.max(now, this.lastCreatedAtMs + 1);
    return new Date(this.lastCreatedAtMs);
  }

  private requireExpectedCurrentResult(inquiryId: string, expectedCurrentResultId?: string) {
    if (!expectedCurrentResultId) {
      return;
    }

    const currentResult = this.results
      .filter((storedResult) => storedResult.inquiryId === inquiryId)
      .sort(compareAiQualificationResults)
      .at(-1);

    if (currentResult?.id !== expectedCurrentResultId) {
      throw new ExpectedCurrentMismatchError(
        "guidance_input_required: current AI result changed before follow-up guidance could be saved."
      );
    }
  }
}

const globalForAiQualifications = globalThis as unknown as {
  aiQualificationRepository?: InMemoryAiQualificationRepository;
};

export function getAiQualificationRepository(): AiQualificationRepository {
  if (process.env.DATABASE_URL) {
    return new PrismaAiQualificationRepository(prisma);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required for persisted AI qualification access.");
  }

  globalForAiQualifications.aiQualificationRepository ??= new InMemoryAiQualificationRepository();
  return globalForAiQualifications.aiQualificationRepository;
}

export function resetFallbackAiQualificationRepositoryForTests() {
  globalForAiQualifications.aiQualificationRepository = undefined;
}

export class PrismaAiQualificationRepository implements BackendTaggedAiQualificationRepository {
  readonly backend = "prisma";

  constructor(private readonly client: PrismaClient) {}

  async findCurrentByInquiryId(inquiryId: string): Promise<AiQualificationResultRecord | null> {
    const row = await this.client.inquiryAiQualificationResult.findFirst({
      orderBy: [{ createdSequence: "desc" }],
      where: { inquiryId }
    });

    return row ? materializeAiQualificationResult(row) : null;
  }

  async listByInquiryId(inquiryId: string): Promise<AiQualificationResultRecord[]> {
    const rows = await this.client.inquiryAiQualificationResult.findMany({
      orderBy: [{ createdSequence: "asc" }],
      where: { inquiryId }
    });

    return rows.map(materializeAiQualificationResult);
  }

  async saveResult(input: PersistAiQualificationResultInput) {
    return this.client.$transaction((transaction) =>
      savePrismaAiQualificationResult(transaction as PrismaClient, input)
    );
  }

  async saveResultWithEvents(
    input: PersistAiQualificationResultInput,
    options: SaveAiQualificationWithEventsOptions
  ) {
    return this.client.$transaction(async (transaction) => {
      await requireExpectedCurrentPrismaResult(
        transaction as PrismaClient,
        input.inquiryId,
        options.expectedCurrentResultId
      );
      const result = await savePrismaAiQualificationResult(transaction as PrismaClient, input);
      let statusWasUpdated = false;

      if (options.status) {
        const updateResult = await transaction.inquiry.updateMany({
          data: { status: options.status },
          where: {
            id: input.inquiryId,
            status: { notIn: ["Closed", "Escalated"] }
          }
        });
        statusWasUpdated = updateResult.count > 0;
      }

      for (const eventInput of eventsForAppliedStatusUpdate(
        options.events,
        Boolean(options.status),
        statusWasUpdated
      )) {
        await transaction.inquiryEvent.create({
          data: toPrismaInquiryEventCreateData(eventInput)
        });
      }

      return result;
    });
  }

  async deleteByInquiryId(inquiryId: string) {
    await this.client.inquiryAiQualificationResult.deleteMany({ where: { inquiryId } });
  }

  async clear() {
    await this.client.inquiryAiQualificationResult.deleteMany();
  }
}

async function requireExpectedCurrentPrismaResult(
  client: PrismaClient,
  inquiryId: string,
  expectedCurrentResultId?: string
) {
  if (!expectedCurrentResultId) {
    return;
  }

  await client.$queryRaw`SELECT id FROM "Inquiry" WHERE id = ${inquiryId} FOR UPDATE`;
  const currentResult = await client.inquiryAiQualificationResult.findFirst({
    orderBy: [{ createdSequence: "desc" }],
    select: { id: true },
    where: { inquiryId }
  });

  if (currentResult?.id !== expectedCurrentResultId) {
    throw new ExpectedCurrentMismatchError(
      "guidance_input_required: current AI result changed before follow-up guidance could be saved."
    );
  }
}

async function savePrismaAiQualificationResult(
  client: PrismaClient,
  input: PersistAiQualificationResultInput
) {
  const validatedInput = validatePersistInput(input);
  const row = await client.inquiryAiQualificationResult.create({
    data: {
      inquiryId: validatedInput.inquiryId,
      id: input.id,
      businessConfigVersionId: validatedInput.businessConfigVersionId,
      businessConfigKey: validatedInput.businessConfigKey,
      businessConfigVersion: validatedInput.businessConfigVersion,
      contractVersion: validatedInput.contractVersion,
      validationStatus: validatedInput.validationStatus,
      primaryCategoryKey: validatedInput.primaryCategoryKey,
      secondaryTagKeys: validatedInput.secondaryTagKeys,
      extractedFields: validatedInput.extractedFields as unknown as Prisma.InputJsonValue,
      missingFieldKeys: validatedInput.missingFieldKeys,
      confidence: validatedInput.confidence,
      confidenceRationale: validatedInput.confidenceRationale,
      riskFlags: validatedInput.riskFlags as unknown as Prisma.InputJsonValue,
      suggestedRoute:
        validatedInput.suggestedRoute === null
          ? Prisma.DbNull
          : (validatedInput.suggestedRoute as unknown as Prisma.InputJsonValue),
      suggestedRouteTargetKey: validatedInput.suggestedRoute?.routeTargetKey ?? null,
      aiHumanReviewRequired: validatedInput.aiHumanReviewRequired,
      enforcedHumanReviewRequired: validatedInput.enforcedHumanReviewRequired,
      suggestedNextStep:
        validatedInput.suggestedNextStep === null
          ? Prisma.DbNull
          : (validatedInput.suggestedNextStep as unknown as Prisma.InputJsonValue),
      failureReason: validatedInput.failureReason,
      validationIssues: validatedInput.validationIssues as unknown as Prisma.InputJsonValue,
      reviewReasonKeys: validatedInput.reviewReasonKeys,
      candidateSource: validatedInput.candidateSource,
      actorType: validatedInput.actorType,
      actorId: validatedInput.actorId,
      actorLabel: validatedInput.actorLabel
    }
  });

  return materializeAiQualificationResult(row);
}

function materializeAiQualificationResult(row: unknown) {
  const value = row as AiQualificationResultRecord;
  return aiQualificationResultRecordSchema.parse(value);
}

function validatePersistInput(input: PersistAiQualificationResultInput) {
  const now = new Date();

  return aiQualificationResultRecordSchema.parse({
    ...input,
    id: input.id ?? "pending-ai-qualification-result",
    createdAt: now,
    updatedAt: now
  });
}

async function shouldApplyReviewStatusUpdate(
  options: SaveAiQualificationWithEventsOptions,
  inquiryId: string
) {
  const currentInquiry = await options.inquiryRepository.findById(inquiryId);

  return Boolean(
    currentInquiry &&
      currentInquiry.status !== "Closed" &&
      currentInquiry.status !== "Escalated"
  );
}

function eventsForAppliedStatusUpdate(
  events: SaveAiQualificationWithEventsOptions["events"],
  statusWasRequested: boolean,
  statusWasUpdated: boolean
) {
  if (!statusWasRequested || statusWasUpdated) {
    return events;
  }

  return events.filter((eventInput) => eventInput.eventType !== "status_changed");
}

function compareAiQualificationResults(
  left: AiQualificationResultRecord,
  right: AiQualificationResultRecord
) {
  const createdAtDelta = left.createdAt.getTime() - right.createdAt.getTime();
  if (createdAtDelta !== 0) {
    return createdAtDelta;
  }

  return left.id.localeCompare(right.id);
}

function cloneAiQualificationResult(result: AiQualificationResultRecord) {
  return aiQualificationResultRecordSchema.parse(structuredClone(result));
}
