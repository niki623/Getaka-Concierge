import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  qualificationFieldRecordSchema,
  qualificationRecordSchema,
  routeResultRecordSchema,
  type QualificationFieldRecord,
  type QualificationRecord,
  type RouteResultRecord
} from "./schema";
import type {
  PersistQualificationInput,
  QualificationRepository,
  SavedQualificationSnapshot,
  SaveWithEventsOptions
} from "./types";
import { QualificationRepositoryConflictError as RepositoryConflictError } from "./types";
import { toPrismaInquiryEventCreateData } from "../status-audit/repository";

export class InMemoryQualificationRepository implements QualificationRepository {
  readonly backend = "memory";
  private qualifications = new Map<string, QualificationRecord>();
  private routeResults: RouteResultRecord[] = [];
  private nextQualificationId = 1;
  private nextFieldId = 1;
  private nextRouteResultId = 1;

  async findByInquiryId(inquiryId: string) {
    const qualification = this.qualifications.get(inquiryId);

    if (!qualification) {
      return null;
    }

    const routeResult = this.routeResults.find(
      (result) => result.id === qualification.currentRouteResultId
    );

    if (!routeResult) {
      return null;
    }

    return cloneSnapshot({ qualification, routeResult });
  }

  async listRouteResults(inquiryId: string) {
    return this.routeResults
      .filter((result) => result.inquiryId === inquiryId)
      .sort(compareRouteResults)
      .map(cloneRouteResult);
  }

  async saveSnapshot(input: PersistQualificationInput) {
    const snapshot = this.buildSnapshot(input);
    this.qualifications.set(input.inquiryId, cloneQualification(snapshot.qualification));
    this.routeResults.push(cloneRouteResult(snapshot.routeResult));

    return cloneSnapshot(snapshot);
  }

  async saveSnapshotWithEvents(input: PersistQualificationInput, options: SaveWithEventsOptions) {
    const previousInquiry = await options.inquiryRepository.findById(input.inquiryId);
    const previousQualification = this.qualifications.get(input.inquiryId);
    const previousRouteResults = [...this.routeResults];

    try {
      enforceExpectedInquiryStatus(previousInquiry?.status ?? null, options.expectedInquiryStatus);
      enforceExpectedVersion(previousQualification?.updatedAt ?? null, options.expectedQualificationUpdatedAt);
      enforceExpectedRouteResult(
        previousQualification?.currentRouteResultId ?? null,
        options.expectedCurrentRouteResultId
      );
      const snapshot = await this.saveSnapshot(input);
      await options.inquiryRepository.updateStatus(input.inquiryId, options.status);
      await options.eventRepository.createMany(options.events);

      return snapshot;
    } catch (error) {
      if (previousQualification) {
        this.qualifications.set(input.inquiryId, previousQualification);
      } else {
        this.qualifications.delete(input.inquiryId);
      }

      this.routeResults = previousRouteResults;

      if (previousInquiry) {
        await options.inquiryRepository.updateStatus(input.inquiryId, previousInquiry.status);
      }

      throw error;
    }
  }

  async deleteByInquiryId(inquiryId: string) {
    this.qualifications.delete(inquiryId);
    this.routeResults = this.routeResults.filter((result) => result.inquiryId !== inquiryId);
  }

  async clear() {
    this.qualifications.clear();
    this.routeResults = [];
    this.nextQualificationId = 1;
    this.nextFieldId = 1;
    this.nextRouteResultId = 1;
  }

  private buildSnapshot(input: PersistQualificationInput): SavedQualificationSnapshot {
    const now = new Date();
    const existing = this.qualifications.get(input.inquiryId);
    const qualificationId = existing?.id ?? `qualification-${this.nextQualificationId++}`;
    const routeResultId = `route-result-${this.nextRouteResultId++}`;
    const fields = input.qualification.fields.map((field) =>
      qualificationFieldRecordSchema.parse({
        id: `qualification-field-${this.nextFieldId++}`,
        qualificationId,
        inquiryId: input.inquiryId,
        fieldKey: field.fieldKey,
        value: field.value,
        valueMode: field.valueMode,
        isRequired: field.isRequired,
        isMissing: field.isMissing,
        note: field.note,
        createdAt: now,
        updatedAt: now
      })
    );
    const qualification = qualificationRecordSchema.parse({
      id: qualificationId,
      inquiryId: input.inquiryId,
      businessConfigVersionId: input.businessConfigVersionId,
      businessConfigKey: input.businessConfigKey,
      businessConfigVersion: input.businessConfigVersion,
      primaryCategoryKey: input.qualification.primaryCategoryKey,
      secondaryTagKeys: input.qualification.secondaryTagKeys,
      fields,
      missingFieldKeys: input.qualification.missingFieldKeys,
      holdReasonKey: input.qualification.holdReasonKey,
      currentRouteResultId: routeResultId,
      suggestedNextAction: input.qualification.suggestedNextAction,
      actorType: input.qualification.actorType,
      actorId: input.qualification.actorId,
      actorLabel: input.qualification.actorLabel,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    });
    const routeResult = routeResultRecordSchema.parse({
      id: routeResultId,
      inquiryId: input.inquiryId,
      qualificationId,
      businessConfigVersionId: input.businessConfigVersionId,
      businessConfigKey: input.businessConfigKey,
      businessConfigVersion: input.businessConfigVersion,
      decision: input.routeResult.decision,
      routeTargetKey: input.routeResult.routeTargetKey,
      ownerId: input.routeResult.ownerId,
      workflowKey: input.routeResult.workflowKey,
      assignmentMode: input.routeResult.assignmentMode,
      holdReasonKey: input.routeResult.holdReasonKey,
      reason: input.routeResult.reason,
      actorType: input.routeResult.actorType,
      actorId: input.routeResult.actorId,
      actorLabel: input.routeResult.actorLabel,
      createdAt: now
    });

    return { qualification, routeResult };
  }
}

export class PrismaQualificationRepository implements QualificationRepository {
  readonly backend = "prisma";

  constructor(private readonly client: PrismaClient) {}

  async findByInquiryId(inquiryId: string) {
    const row = await this.client.inquiryQualification.findUnique({
      include: { fields: { orderBy: { fieldKey: "asc" } } },
      where: { inquiryId }
    });

    if (!row?.currentRouteResultId) {
      return null;
    }

    const routeResult = await this.client.inquiryRouteResult.findUnique({
      where: { id: row.currentRouteResultId }
    });

    return routeResult
      ? materializeSnapshot(row, row.fields, routeResult)
      : null;
  }

  async listRouteResults(inquiryId: string) {
    const rows = await this.client.inquiryRouteResult.findMany({
      orderBy: [
        { createdAt: "asc" },
        { id: "asc" }
      ],
      where: { inquiryId }
    });

    return rows.map(materializeRouteResult);
  }

  async saveSnapshot(input: PersistQualificationInput) {
    return this.client.$transaction(async (transaction) =>
      savePrismaSnapshot(transaction as PrismaClient, input)
    );
  }

  async saveSnapshotWithEvents(input: PersistQualificationInput, options: SaveWithEventsOptions) {
    try {
      return await this.client.$transaction(async (transaction) => {
        const snapshot = await savePrismaSnapshot(
          transaction as PrismaClient,
          input,
          options.expectedQualificationUpdatedAt,
          options.expectedCurrentRouteResultId
        );
        await updatePrismaInquiryStatus(transaction as PrismaClient, input, options);

        for (const eventInput of options.events) {
          await transaction.inquiryEvent.create({
            data: toPrismaInquiryEventCreateData(eventInput)
          });
        }

        return snapshot;
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        raiseExpectedVersionConflict();
      }

      throw error;
    }
  }

  async deleteByInquiryId(inquiryId: string) {
    await this.client.inquiryQualification.deleteMany({ where: { inquiryId } });
    await this.client.inquiryRouteResult.deleteMany({ where: { inquiryId } });
  }

  async clear() {
    await this.client.inquiryQualificationField.deleteMany();
    await this.client.inquiryQualification.deleteMany();
    await this.client.inquiryRouteResult.deleteMany();
  }
}

const globalForQualifications = globalThis as unknown as {
  qualificationRepository?: InMemoryQualificationRepository;
};

export function getQualificationRepository(): QualificationRepository {
  if (process.env.DATABASE_URL) {
    return new PrismaQualificationRepository(prisma);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required for persisted qualification access.");
  }

  globalForQualifications.qualificationRepository ??= new InMemoryQualificationRepository();
  return globalForQualifications.qualificationRepository;
}

export function resetFallbackQualificationRepositoryForTests() {
  globalForQualifications.qualificationRepository = undefined;
}

async function savePrismaSnapshot(
  client: PrismaClient,
  input: PersistQualificationInput,
  expectedQualificationUpdatedAt?: string,
  expectedCurrentRouteResultId?: string | null
): Promise<SavedQualificationSnapshot> {
  const existing = await client.inquiryQualification.findUnique({
    where: { inquiryId: input.inquiryId }
  });
  enforceExpectedRouteResult(existing?.currentRouteResultId ?? null, expectedCurrentRouteResultId);
  const fieldCreateData = input.qualification.fields.map((field) => ({
    inquiryId: input.inquiryId,
    fieldKey: field.fieldKey,
    value: field.value,
    valueMode: field.valueMode,
    isRequired: field.isRequired,
    isMissing: field.isMissing,
    note: field.note
  }));
  const qualification = existing
    ? expectedQualificationUpdatedAt
      ? await updatePrismaQualificationWithExpectedVersion(
          client,
          input,
          existing.id,
          fieldCreateData,
          expectedQualificationUpdatedAt
        )
      : await client.inquiryQualification.update({
        data: {
          businessConfigVersionId: input.businessConfigVersionId,
          businessConfigKey: input.businessConfigKey,
          businessConfigVersion: input.businessConfigVersion,
          primaryCategoryKey: input.qualification.primaryCategoryKey,
          secondaryTagKeys: input.qualification.secondaryTagKeys,
          missingFieldKeys: input.qualification.missingFieldKeys,
          holdReasonKey: input.qualification.holdReasonKey,
          suggestedNextAction: input.qualification.suggestedNextAction,
          actorType: input.qualification.actorType,
          actorId: input.qualification.actorId,
          actorLabel: input.qualification.actorLabel,
          fields: {
            deleteMany: {},
            create: fieldCreateData
          }
        },
        include: { fields: { orderBy: { fieldKey: "asc" } } },
        where: { inquiryId: input.inquiryId }
      })
    : expectedQualificationUpdatedAt
      ? raiseExpectedVersionConflict()
      : await client.inquiryQualification.create({
        data: {
          inquiryId: input.inquiryId,
          businessConfigVersionId: input.businessConfigVersionId,
          businessConfigKey: input.businessConfigKey,
          businessConfigVersion: input.businessConfigVersion,
          primaryCategoryKey: input.qualification.primaryCategoryKey,
          secondaryTagKeys: input.qualification.secondaryTagKeys,
          missingFieldKeys: input.qualification.missingFieldKeys,
          holdReasonKey: input.qualification.holdReasonKey,
          suggestedNextAction: input.qualification.suggestedNextAction,
          actorType: input.qualification.actorType,
          actorId: input.qualification.actorId,
          actorLabel: input.qualification.actorLabel,
          fields: { create: fieldCreateData }
        },
        include: { fields: { orderBy: { fieldKey: "asc" } } }
      });
  const routeResult = await client.inquiryRouteResult.create({
    data: {
      inquiryId: input.inquiryId,
      qualificationId: qualification.id,
      businessConfigVersionId: input.businessConfigVersionId,
      businessConfigKey: input.businessConfigKey,
      businessConfigVersion: input.businessConfigVersion,
      decision: input.routeResult.decision,
      routeTargetKey: input.routeResult.routeTargetKey,
      ownerId: input.routeResult.ownerId,
      workflowKey: input.routeResult.workflowKey,
      assignmentMode: input.routeResult.assignmentMode,
      holdReasonKey: input.routeResult.holdReasonKey,
      reason: input.routeResult.reason,
      actorType: input.routeResult.actorType,
      actorId: input.routeResult.actorId,
      actorLabel: input.routeResult.actorLabel
    }
  });
  const updatedQualification = await client.inquiryQualification.update({
    data: { currentRouteResultId: routeResult.id },
    include: { fields: { orderBy: { fieldKey: "asc" } } },
    where: { id: qualification.id }
  });

  return materializeSnapshot(updatedQualification, updatedQualification.fields, routeResult);
}

async function updatePrismaQualificationWithExpectedVersion(
  client: PrismaClient,
  input: PersistQualificationInput,
  qualificationId: string,
  fieldCreateData: Array<{
    inquiryId: string;
    fieldKey: string;
    value: string | null;
    valueMode: string;
    isRequired: boolean;
    isMissing: boolean;
    note: string | null;
  }>,
  expectedQualificationUpdatedAt: string
) {
  const updated = await client.inquiryQualification.updateMany({
    data: {
      businessConfigVersionId: input.businessConfigVersionId,
      businessConfigKey: input.businessConfigKey,
      businessConfigVersion: input.businessConfigVersion,
      primaryCategoryKey: input.qualification.primaryCategoryKey,
      secondaryTagKeys: input.qualification.secondaryTagKeys,
      missingFieldKeys: input.qualification.missingFieldKeys,
      holdReasonKey: input.qualification.holdReasonKey,
      suggestedNextAction: input.qualification.suggestedNextAction,
      actorType: input.qualification.actorType,
      actorId: input.qualification.actorId,
      actorLabel: input.qualification.actorLabel
    },
    where: {
      inquiryId: input.inquiryId,
      updatedAt: new Date(expectedQualificationUpdatedAt)
    }
  });

  if (updated.count !== 1) {
    raiseExpectedVersionConflict();
  }

  await client.inquiryQualificationField.deleteMany({ where: { qualificationId } });

  for (const field of fieldCreateData) {
    await client.inquiryQualificationField.create({
      data: {
        ...field,
        qualificationId
      }
    });
  }

  return client.inquiryQualification.findUniqueOrThrow({
    include: { fields: { orderBy: { fieldKey: "asc" } } },
    where: { inquiryId: input.inquiryId }
  });
}

function enforceExpectedVersion(
  currentUpdatedAt: Date | null,
  expectedQualificationUpdatedAt?: string
) {
  if (!expectedQualificationUpdatedAt) {
    return;
  }

  if (!currentUpdatedAt) {
    raiseExpectedVersionConflict("No current qualification exists for stale-save guard.");
  }

  if (currentUpdatedAt.toISOString() !== expectedQualificationUpdatedAt) {
    raiseExpectedVersionConflict();
  }
}

function enforceExpectedInquiryStatus(
  currentStatus: string | null,
  expectedInquiryStatus?: string
) {
  if (!expectedInquiryStatus) {
    return;
  }

  if (currentStatus !== expectedInquiryStatus) {
    raiseExpectedVersionConflict("Inquiry status changed before this save.");
  }
}

function enforceExpectedRouteResult(
  currentRouteResultId: string | null,
  expectedCurrentRouteResultId?: string | null
) {
  if (expectedCurrentRouteResultId === undefined) {
    return;
  }

  if (currentRouteResultId !== expectedCurrentRouteResultId) {
    raiseExpectedVersionConflict("Current route changed before this save.");
  }
}

function raiseExpectedVersionConflict(message = "Current qualification changed before this save."): never {
  throw new RepositoryConflictError(message);
}

async function updatePrismaInquiryStatus(
  client: PrismaClient,
  input: PersistQualificationInput,
  options: SaveWithEventsOptions
) {
  if (!options.expectedInquiryStatus) {
    await client.inquiry.update({
      data: { status: options.status },
      where: { id: input.inquiryId }
    });
    return;
  }

  const updated = await client.inquiry.updateMany({
    data: { status: options.status },
    where: {
      id: input.inquiryId,
      status: options.expectedInquiryStatus
    }
  });

  if (updated.count !== 1) {
    raiseExpectedVersionConflict("Inquiry status changed before this save.");
  }
}

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function materializeSnapshot(
  qualification: unknown,
  fields: unknown[],
  routeResult: unknown
): SavedQualificationSnapshot {
  const parsedQualification = materializeQualification(qualification, fields);

  return {
    qualification: parsedQualification,
    routeResult: materializeRouteResult(routeResult)
  };
}

function materializeQualification(row: unknown, fields: unknown[]): QualificationRecord {
  const value = row as {
    id: string;
    inquiryId: string;
    businessConfigVersionId: string;
    businessConfigKey: string;
    businessConfigVersion: string;
    primaryCategoryKey: string;
    secondaryTagKeys: string[];
    missingFieldKeys: string[];
    holdReasonKey: string | null;
    currentRouteResultId: string | null;
    suggestedNextAction: string | null;
    actorType: string;
    actorId: string | null;
    actorLabel: string | null;
    createdAt: Date;
    updatedAt: Date;
  };

  return qualificationRecordSchema.parse({
    ...value,
    fields: fields.map(materializeField)
  });
}

function materializeField(row: unknown): QualificationFieldRecord {
  const value = row as QualificationFieldRecord;
  return qualificationFieldRecordSchema.parse(value);
}

function materializeRouteResult(row: unknown): RouteResultRecord {
  const value = row as RouteResultRecord;
  return routeResultRecordSchema.parse(value);
}

function compareRouteResults(left: RouteResultRecord, right: RouteResultRecord) {
  const createdAtDelta = left.createdAt.getTime() - right.createdAt.getTime();
  if (createdAtDelta !== 0) {
    return createdAtDelta;
  }

  return left.id.localeCompare(right.id);
}

function cloneSnapshot(snapshot: SavedQualificationSnapshot): SavedQualificationSnapshot {
  return {
    qualification: cloneQualification(snapshot.qualification),
    routeResult: cloneRouteResult(snapshot.routeResult)
  };
}

function cloneQualification(qualification: QualificationRecord): QualificationRecord {
  return qualificationRecordSchema.parse(structuredClone(qualification));
}

function cloneRouteResult(routeResult: RouteResultRecord): RouteResultRecord {
  return routeResultRecordSchema.parse(structuredClone(routeResult));
}
