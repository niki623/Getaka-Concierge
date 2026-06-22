import { ZodError } from "zod";
import { getConfigurationRepository } from "../configuration/repository";
import { ConfigurationValidationError, type ConfigurationRepository } from "../configuration/types";
import { getInquiryRepository, resetFallbackInquiryRepositoryForTests } from "../inquiries/repository";
import type { InquiryRecord, InquiryRepository, InquiryStatus } from "../inquiries/types";
import {
  getInquiryEventRepository,
  resetFallbackInquiryEventRepositoryForTests
} from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRepository,
  QualificationAuditChange
} from "../status-audit/types";
import {
  computeQualificationDraft,
  qualificationInputSchema,
  QualificationSchemaError,
  type SaveManualQualificationInput,
  type SaveManualQualificationPayload
} from "./schema";
import {
  getQualificationRepository,
  resetFallbackQualificationRepositoryForTests
} from "./repository";
import type {
  PersistQualificationInput,
  QualificationRepository,
  SavedQualificationSnapshot
} from "./types";
import { QualificationRepositoryConflictError as RepositoryConflictError } from "./types";

type QualificationServiceDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
  qualificationRepository?: QualificationRepository;
};

type SaveManualQualificationResult = SavedQualificationSnapshot & {
  inquiry: InquiryRecord;
};

let testDependencies: QualificationServiceDependencies | null = null;

export class QualificationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationValidationError";
  }
}

export class QualificationNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationNotFoundError";
  }
}

export class QualificationConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationConflictError";
  }
}

export async function saveManualQualification(
  input: SaveManualQualificationPayload,
  dependencies: QualificationServiceDependencies = {}
): Promise<SaveManualQualificationResult> {
  const parsedInput = parseInput(input);
  const normalizedInput = normalizeActor(parsedInput);
  const {
    inquiryRepository,
    configRepository,
    eventRepository,
    qualificationRepository
  } = resolveDependencies(dependencies);
  const inquiry = await inquiryRepository.findById(normalizedInput.inquiryId);

  if (!inquiry) {
    throw new QualificationNotFoundError(`Inquiry not found: ${normalizedInput.inquiryId}.`);
  }

  const previousSnapshot = await qualificationRepository.findByInquiryId(inquiry.id);
  enforceExpectedVersion(normalizedInput, previousSnapshot);

  const storedConfig = await configRepository.getVersion(
    inquiry.businessConfigKey,
    inquiry.businessConfigVersion
  );

  if (!storedConfig || storedConfig.id !== inquiry.businessConfigVersionId) {
    throw new QualificationConflictError(
      `Inquiry configuration snapshot could not be loaded: ${inquiry.businessConfigKey}@${inquiry.businessConfigVersion}.`
    );
  }

  const draft = computeDraftOrThrow(normalizedInput, storedConfig.config);
  const nextStatus = draft.routeResult.defaultStatus;
  const persistInput: PersistQualificationInput = {
    inquiryId: inquiry.id,
    businessConfigVersionId: inquiry.businessConfigVersionId,
    businessConfigKey: inquiry.businessConfigKey,
    businessConfigVersion: inquiry.businessConfigVersion,
    qualification: draft.qualification,
    routeResult: {
      decision: draft.routeResult.decision,
      routeTargetKey: draft.routeResult.routeTargetKey,
      ownerId: draft.routeResult.ownerId,
      workflowKey: draft.routeResult.workflowKey,
      assignmentMode: draft.routeResult.assignmentMode,
      holdReasonKey: draft.routeResult.holdReasonKey,
      reason: draft.routeResult.reason,
      actorType: draft.routeResult.actorType,
      actorId: draft.routeResult.actorId,
      actorLabel: draft.routeResult.actorLabel
    }
  };
  const events = buildQualificationEvents(
    inquiry,
    previousSnapshot,
    persistInput,
    nextStatus,
    normalizedInput.note
  );
  const saved = await saveAtomically(qualificationRepository, persistInput, {
    inquiryRepository,
    eventRepository,
    status: nextStatus,
    events,
    expectedQualificationUpdatedAt: normalizedInput.expectedQualificationUpdatedAt
  });
  const updatedInquiry = await inquiryRepository.findById(inquiry.id);

  if (!updatedInquiry) {
    throw new QualificationConflictError("Inquiry disappeared after qualification save.");
  }

  return {
    ...saved,
    inquiry: updatedInquiry
  };
}

export async function getQualificationForInquiry(
  inquiryId: string,
  dependencies: QualificationServiceDependencies = {}
) {
  const { qualificationRepository } = resolveDependencies(dependencies);
  return qualificationRepository.findByInquiryId(inquiryId);
}

export function setQualificationServiceDependenciesForTests(
  dependencies: QualificationServiceDependencies
) {
  testDependencies = dependencies;
}

export function resetQualificationServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
  resetFallbackQualificationRepositoryForTests();
}

function parseInput(input: SaveManualQualificationPayload) {
  try {
    return qualificationInputSchema.parse(input);
  } catch (error) {
    throw new QualificationValidationError(
      error instanceof ZodError ? "Invalid qualification payload." : String(error)
    );
  }
}

function normalizeActor(input: SaveManualQualificationInput): SaveManualQualificationInput {
  return {
    ...input,
    actorId: input.actorId ?? (input.actorType === "staff" ? "demo-staff" : undefined)
  };
}

function enforceExpectedVersion(
  input: SaveManualQualificationInput,
  previousSnapshot: SavedQualificationSnapshot | null
) {
  if (!input.expectedQualificationUpdatedAt) {
    return;
  }

  if (!previousSnapshot) {
    throw new QualificationConflictError("No current qualification exists for stale-save guard.");
  }

  if (previousSnapshot.qualification.updatedAt.toISOString() !== input.expectedQualificationUpdatedAt) {
    throw new QualificationConflictError("Current qualification changed before this save.");
  }
}

function computeDraftOrThrow(
  input: SaveManualQualificationInput,
  config: Parameters<typeof computeQualificationDraft>[1]
) {
  try {
    return computeQualificationDraft(input, config);
  } catch (error) {
    if (error instanceof QualificationSchemaError || error instanceof ZodError) {
      throw new QualificationValidationError(error.message);
    }

    throw error;
  }
}

async function saveAtomically(
  qualificationRepository: QualificationRepository,
  input: PersistQualificationInput,
  options: Parameters<NonNullable<QualificationRepository["saveSnapshotWithEvents"]>>[1]
) {
  if (!qualificationRepository.saveSnapshotWithEvents) {
    throw new Error("Qualification repository must support atomic event persistence.");
  }

  try {
    return await qualificationRepository.saveSnapshotWithEvents(input, options);
  } catch (error) {
    if (error instanceof RepositoryConflictError) {
      throw new QualificationConflictError(error.message);
    }

    throw error;
  }
}

function buildQualificationEvents(
  inquiry: InquiryRecord,
  previousSnapshot: SavedQualificationSnapshot | null,
  input: PersistQualificationInput,
  nextStatus: InquiryStatus,
  note?: string
): CreateInquiryEventRepositoryInput[] {
  const now = new Date();
  const nextTimestamp = createEventTimestampFactory(now);
  const base = {
    inquiryId: inquiry.id,
    source: "manual_entry" as const,
    actorType: input.qualification.actorType,
    actorId: input.qualification.actorId,
    businessConfigVersionId: input.businessConfigVersionId,
    businessConfigKey: input.businessConfigKey,
    businessConfigVersion: input.businessConfigVersion
  };
  const metadataBase = compactUndefinedValues({
    businessConfigVersionId: input.businessConfigVersionId,
    businessConfigKey: input.businessConfigKey,
    businessConfigVersion: input.businessConfigVersion,
    actorType: input.qualification.actorType,
    actorId: input.qualification.actorId,
    actorLabel: input.qualification.actorLabel ?? undefined,
    note,
    occurredAt: now.toISOString()
  });
  const changes = buildQualificationChanges(inquiry, previousSnapshot, input, nextStatus);
  const events: CreateInquiryEventRepositoryInput[] = [
    {
      ...base,
      eventType: "manual_qualification_saved",
      metadata: {
        ...metadataBase,
        changes
      },
      occurredAt: nextTimestamp()
    },
    {
      ...base,
      eventType: "route_decided",
      metadata: {
        ...metadataBase,
        previousDecision: previousSnapshot?.routeResult.decision ?? null,
        decision: input.routeResult.decision,
        routeTargetKey: input.routeResult.routeTargetKey,
        ownerId: input.routeResult.ownerId,
        workflowKey: input.routeResult.workflowKey,
        assignmentMode: input.routeResult.assignmentMode,
        holdReasonKey: input.routeResult.holdReasonKey,
        reason: input.routeResult.reason,
        missingFieldKeys: input.qualification.missingFieldKeys
      },
      occurredAt: nextTimestamp()
    }
  ];

  if (input.routeResult.decision === "held" && input.routeResult.holdReasonKey) {
    events.push({
      ...base,
      eventType: "hold_created",
      metadata: {
        ...metadataBase,
        previousHoldReasonKey: previousSnapshot?.routeResult.holdReasonKey ?? null,
        holdReasonKey: input.routeResult.holdReasonKey,
        reason: input.routeResult.reason,
        missingFieldKeys: input.qualification.missingFieldKeys,
        assignmentMode: input.routeResult.assignmentMode
      },
      occurredAt: nextTimestamp()
    });
  }

  if (inquiry.status !== nextStatus) {
    events.push({
      ...base,
      eventType: "status_changed",
      metadata: {
        ...metadataBase,
        fromStatus: inquiry.status,
        toStatus: nextStatus,
        reason: input.routeResult.reason,
        accepted: true
      },
      occurredAt: nextTimestamp()
    });
  }

  return events;
}

function buildQualificationChanges(
  inquiry: InquiryRecord,
  previousSnapshot: SavedQualificationSnapshot | null,
  input: PersistQualificationInput,
  nextStatus: InquiryStatus
): QualificationAuditChange[] {
  const previousQualification = previousSnapshot?.qualification;
  const previousRouteResult = previousSnapshot?.routeResult;
  const changes: QualificationAuditChange[] = [
    change("primaryCategoryKey", previousQualification?.primaryCategoryKey ?? null, input.qualification.primaryCategoryKey),
    change("secondaryTagKeys", previousQualification?.secondaryTagKeys ?? [], input.qualification.secondaryTagKeys),
    change("missingFieldKeys", previousQualification?.missingFieldKeys ?? [], input.qualification.missingFieldKeys),
    change("routeTargetKey", previousRouteResult?.routeTargetKey ?? null, input.routeResult.routeTargetKey),
    change("ownerId", previousRouteResult?.ownerId ?? null, input.routeResult.ownerId),
    change("workflowKey", previousRouteResult?.workflowKey ?? null, input.routeResult.workflowKey),
    change("holdReasonKey", previousRouteResult?.holdReasonKey ?? null, input.routeResult.holdReasonKey),
    change("suggestedNextAction", previousQualification?.suggestedNextAction ?? null, input.qualification.suggestedNextAction),
    change("status", inquiry.status, nextStatus)
  ];
  const previousFields = new Map(
    previousQualification?.fields.map((field) => [field.fieldKey, fieldAuditState(field)]) ?? []
  );
  const currentFields = new Map(
    input.qualification.fields.map((field) => [field.fieldKey, fieldAuditState(field)])
  );
  const fieldKeys = [...new Set([...previousFields.keys(), ...currentFields.keys()])].sort();

  for (const fieldKey of fieldKeys) {
    changes.push({
      field: "field",
      fieldKey,
      previousValue: previousFields.get(fieldKey) ?? null,
      newValue: currentFields.get(fieldKey) ?? null
    });
  }

  const filteredChanges = changes.filter(
    (item) => JSON.stringify(item.previousValue) !== JSON.stringify(item.newValue)
  );

  return filteredChanges.length > 0
    ? filteredChanges
    : [change("qualification", null, "saved")];
}

function fieldAuditState(field: {
  value: string | null;
  valueMode: string;
  isRequired: boolean;
  isMissing: boolean;
  note: string | null;
}) {
  return {
    value: field.value,
    valueMode: field.valueMode,
    isRequired: field.isRequired,
    isMissing: field.isMissing,
    note: field.note
  };
}

function change(
  field: string,
  previousValue: unknown,
  newValue: unknown,
  fieldKey?: string
): QualificationAuditChange {
  return fieldKey ? { field, fieldKey, previousValue, newValue } : { field, previousValue, newValue };
}

function createEventTimestampFactory(baseTimestamp: Date) {
  let offsetMs = 0;

  return () => new Date(baseTimestamp.getTime() + offsetMs++);
}

function compactUndefinedValues<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, Exclude<unknown, undefined>] => {
      const [, nestedValue] = entry;
      return nestedValue !== undefined;
    })
  );
}

function resolveDependencies(dependencies: QualificationServiceDependencies) {
  try {
    return {
      inquiryRepository:
        dependencies.inquiryRepository ??
        testDependencies?.inquiryRepository ??
        getInquiryRepository(),
      configRepository:
        dependencies.configRepository ??
        testDependencies?.configRepository ??
        getConfigurationRepository(),
      eventRepository:
        dependencies.eventRepository ??
        testDependencies?.eventRepository ??
        getInquiryEventRepository(),
      qualificationRepository:
        dependencies.qualificationRepository ??
        testDependencies?.qualificationRepository ??
        getQualificationRepository()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new QualificationConflictError(error.message);
    }

    throw error;
  }
}
