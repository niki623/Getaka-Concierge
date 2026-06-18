import { createHash } from "node:crypto";
import type { ConfigurationRepository } from "../configuration/types";
import { getConfigurationRepository } from "../configuration/repository";
import { ConfigurationValidationError } from "../configuration/types";
import { getBusinessConfigVersion, getDefaultBusinessConfig } from "../configuration/service";
import {
  getInquiryEventRepository,
  resetFallbackInquiryEventRepositoryForTests
} from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventActorType,
  InquiryEventRepository
} from "../status-audit/types";
import {
  DUPLICATE_CANDIDATE_WINDOW_MS,
  DUPLICATE_SUSPECTED_REASON
} from "./duplicate-detection";
import {
  buildInboundMessageFromCaptureInput,
  inboundMessageSchema,
  type InboundMessage,
  type InboundMessageInput
} from "./inbound-message";
import {
  type CreateInquiryRepositoryInput,
  createInquiryResultSchema,
  type CaptureInquiryInput,
  type CreateInquiryResult,
  type DuplicateCheckResult,
  type InquiryRecord
} from "./schema";
import { getInquiryRepository, resetFallbackInquiryRepositoryForTests } from "./repository";
import type { InquiryRepository } from "./types";

type InquiryServiceDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
};

let testDependencies: InquiryServiceDependencies | null = null;

export class InquiryConfigurationNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryConfigurationNotFoundError";
  }
}

export class InquiryConfigurationConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryConfigurationConflictError";
  }
}

export class InquiryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryValidationError";
  }
}

export async function createInquiryFromCaptureInput(
  input: CaptureInquiryInput,
  dependencies: InquiryServiceDependencies = {}
): Promise<CreateInquiryResult> {
  try {
    return createInquiryFromInboundMessage(
      buildInboundMessageFromCaptureInput(input),
      dependencies
    );
  } catch (error) {
    if (error instanceof InquiryConfigurationConflictError) {
      throw error;
    }

    throw new InquiryValidationError("Invalid inquiry capture payload.");
  }
}

export async function createInquiryFromInboundMessage(
  input: InboundMessageInput,
  dependencies: InquiryServiceDependencies = {}
): Promise<CreateInquiryResult> {
  const parsedInput = inboundMessageSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new InquiryValidationError("Invalid inbound message payload.");
  }

  const { inquiryRepository, configRepository, eventRepository } = resolveDependencies(dependencies);
  const configVersion = await resolveBusinessConfigVersion(parsedInput.data, configRepository);
  const checkedAt = new Date();
  const exactMessageId = parsedInput.data.channelMessageId;

  if (exactMessageId) {
    const existingInquiry = await inquiryRepository.findByChannelMessageId(
      parsedInput.data.channel,
      exactMessageId
    );

    if (existingInquiry) {
      const duplicate = buildExactDuplicateResult(existingInquiry.id, checkedAt);
      await eventRepository.createMany(
        buildExactDuplicateEvents(parsedInput.data, existingInquiry, duplicate)
      );

      return createInquiryResultSchema.parse({
        inquiry: existingInquiry,
        duplicate
      });
    }
  }

  const duplicateCandidate = exactMessageId
    ? null
    : await inquiryRepository.findDuplicateCandidate({
        channel: parsedInput.data.channel,
        normalizedMessage: parsedInput.data.normalizedMessage,
        receivedAt: parsedInput.data.receivedAt,
        senderIdentifier: parsedInput.data.senderIdentifier,
        senderName: parsedInput.data.senderName,
        windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
      });
  const duplicate = duplicateCandidate
    ? buildDuplicateCandidateResult(duplicateCandidate.id, checkedAt)
    : buildUniqueDuplicateResult(checkedAt);

  const createInput: CreateInquiryRepositoryInput = {
    ...parsedInput.data,
    businessConfigVersionId: configVersion.id,
    businessConfigKey: configVersion.config.businessConfigKey,
    businessConfigVersion: configVersion.config.businessConfigVersion,
    duplicateCheckStatus: duplicateCandidate ? "DuplicateCandidate" : "Unique",
    duplicateMatchType: duplicateCandidate ? "sender_normalized_message_window" : null,
    duplicateMatchedInquiryId: duplicateCandidate?.id ?? null,
    duplicateReason: duplicateCandidate ? DUPLICATE_SUSPECTED_REASON : null,
    duplicateCheckedAt: checkedAt,
    duplicateWindowMs: duplicateCandidate ? DUPLICATE_CANDIDATE_WINDOW_MS : null
  };

  try {
    const inquiry = await createInquiryWithRequiredEvents(
      inquiryRepository,
      eventRepository,
      createInput,
      parsedInput.data,
      duplicate
    );

    return createInquiryResultSchema.parse({ inquiry, duplicate });
  } catch (error) {
    if (!exactMessageId || !isChannelMessageIdUniqueConstraintError(error)) {
      throw error;
    }

    const existingInquiry = await inquiryRepository.findByChannelMessageId(
      parsedInput.data.channel,
      exactMessageId
    );

    if (!existingInquiry) {
      throw error;
    }

    const duplicate = buildExactDuplicateResult(existingInquiry.id, new Date());
    await eventRepository.createMany(
      buildExactDuplicateEvents(parsedInput.data, existingInquiry, duplicate)
    );

    return createInquiryResultSchema.parse({ inquiry: existingInquiry, duplicate });
  }
}

export async function listInquiries(dependencies: InquiryServiceDependencies = {}) {
  const { inquiryRepository } = resolveDependencies(dependencies);
  return inquiryRepository.list();
}

export function setInquiryServiceDependenciesForTests(
  dependencies: InquiryServiceDependencies
) {
  testDependencies = dependencies;
}

export function resetInquiryServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
}

async function resolveBusinessConfigVersion(
  input: {
    businessConfigKey?: string;
    businessConfigVersion?: string;
  },
  configRepository: ConfigurationRepository
) {
  if (input.businessConfigKey || input.businessConfigVersion) {
    if (!input.businessConfigKey || !input.businessConfigVersion) {
      throw new InquiryConfigurationNotFoundError(
        "Both businessConfigKey and businessConfigVersion are required for explicit configuration references."
      );
    }

    const config = await getBusinessConfigVersion(
      input.businessConfigKey,
      input.businessConfigVersion,
      configRepository
    );

    if (!config) {
      throw new InquiryConfigurationNotFoundError(
        `Business configuration not found: ${input.businessConfigKey}@${input.businessConfigVersion}.`
      );
    }

    if (!config.isActive) {
      throw new InquiryConfigurationConflictError(
        `Business configuration is not active: ${input.businessConfigKey}@${input.businessConfigVersion}.`
      );
    }

    return loadStoredConfigVersion(
      config.businessConfigKey,
      config.businessConfigVersion,
      configRepository
    );
  }

  try {
    const config = await getDefaultBusinessConfig(configRepository);
    return loadStoredConfigVersion(
      config.businessConfigKey,
      config.businessConfigVersion,
      configRepository
    );
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new InquiryConfigurationConflictError(error.message);
    }

    throw error;
  }
}

async function loadStoredConfigVersion(
  businessConfigKey: string,
  businessConfigVersion: string,
  configRepository: ConfigurationRepository
) {
  const configVersion = await configRepository.getVersion(businessConfigKey, businessConfigVersion);

  if (!configVersion) {
    throw new InquiryConfigurationConflictError(
      `Resolved business configuration could not be loaded: ${businessConfigKey}@${businessConfigVersion}.`
    );
  }

  return configVersion;
}

function resolveDependencies(dependencies: InquiryServiceDependencies) {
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
        getInquiryEventRepository()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new InquiryConfigurationConflictError(error.message);
    }

    throw error;
  }
}

function buildUniqueDuplicateResult(checkedAt: Date): DuplicateCheckResult {
  return {
    disposition: "created_unique",
    matchType: "none",
    matchedInquiryId: null,
    reason: null,
    checkedAt,
    windowMs: null
  };
}

function buildExactDuplicateResult(
  matchedInquiryId: string,
  checkedAt: Date
): DuplicateCheckResult {
  return {
    disposition: "existing_returned",
    matchType: "channel_message_id",
    matchedInquiryId,
    reason: null,
    checkedAt,
    windowMs: null
  };
}

function buildDuplicateCandidateResult(
  matchedInquiryId: string,
  checkedAt: Date
): DuplicateCheckResult {
  return {
    disposition: "duplicate_candidate_created",
    matchType: "sender_normalized_message_window",
    matchedInquiryId,
    reason: DUPLICATE_SUSPECTED_REASON,
    checkedAt,
    windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
  };
}

async function createInquiryWithRequiredEvents(
  inquiryRepository: InquiryRepository,
  eventRepository: InquiryEventRepository,
  input: CreateInquiryRepositoryInput,
  inboundMessage: InboundMessage,
  duplicate: DuplicateCheckResult
) {
  if (inquiryRepository.createWithEvents && isPrismaEventRepository(eventRepository)) {
    const result = await inquiryRepository.createWithEvents(input, (inquiry) =>
      buildNewInquiryEvents(inboundMessage, inquiry, duplicate)
    );

    return result.inquiry;
  }

  if (!inquiryRepository.deleteById) {
    throw new Error(
      "Inquiry repository must support rollback when events cannot be persisted atomically."
    );
  }

  const inquiry = await inquiryRepository.create(input);

  try {
    await eventRepository.createMany(buildNewInquiryEvents(inboundMessage, inquiry, duplicate));
  } catch (error) {
    await inquiryRepository.deleteById?.(inquiry.id);
    throw error;
  }

  return inquiry;
}

function buildNewInquiryEvents(
  inboundMessage: InboundMessage,
  inquiry: InquiryRecord,
  duplicate: DuplicateCheckResult
): CreateInquiryEventRepositoryInput[] {
  const nextTimestamp = createEventTimestampFactory(duplicate.checkedAt);
  const events = [
    buildMessageReceivedEvent(inboundMessage, inquiry, nextTimestamp),
    buildInquiryCreatedEvent(inquiry, nextTimestamp)
  ];

  if (duplicate.disposition === "duplicate_candidate_created") {
    events.push(buildDuplicateSuspectedEvent(inboundMessage, inquiry, duplicate, nextTimestamp));
  }

  return events;
}

function buildExactDuplicateEvents(
  inboundMessage: InboundMessage,
  inquiry: InquiryRecord,
  duplicate: DuplicateCheckResult
): CreateInquiryEventRepositoryInput[] {
  const nextTimestamp = createEventTimestampFactory(duplicate.checkedAt);

  return [
    buildMessageReceivedEvent(inboundMessage, inquiry, nextTimestamp),
    buildDuplicateDetectedEvent(inboundMessage, inquiry, duplicate, nextTimestamp)
  ];
}

function buildMessageReceivedEvent(
  inboundMessage: InboundMessage,
  inquiry: InquiryRecord,
  nextTimestamp: () => Date
): CreateInquiryEventRepositoryInput {
  const timestamp = nextTimestamp();

  return {
    inquiryId: inquiry.id,
    eventType: "message_received",
    source: inboundMessage.source,
    actorType: actorTypeForSource(inboundMessage.source),
    actorId: null,
    ...businessConfigSnapshotFromInquiry(inquiry),
    metadata: {
      channel: inboundMessage.channel,
      channelMessageId: inboundMessage.channelMessageId ?? null,
      senderIdentifierPresent: Boolean(inboundMessage.senderIdentifier),
      senderNamePresent: Boolean(inboundMessage.senderName),
      receivedAt: inboundMessage.receivedAt.toISOString(),
      normalizedMessageHash: hashNormalizedMessage(inboundMessage.normalizedMessage),
      attachmentReferenceCount: inboundMessage.attachmentReferences.length,
      attachmentReferenceTypes: inboundMessage.attachmentReferences.map((reference) => reference.type)
    },
    occurredAt: timestamp,
    createdAt: timestamp
  };
}

function buildInquiryCreatedEvent(
  inquiry: InquiryRecord,
  nextTimestamp: () => Date
): CreateInquiryEventRepositoryInput {
  const timestamp = nextTimestamp();

  return {
    inquiryId: inquiry.id,
    eventType: "inquiry_created",
    source: inquiry.source,
    actorType: actorTypeForSource(inquiry.source),
    actorId: null,
    ...businessConfigSnapshotFromInquiry(inquiry),
    metadata: {
      inquiryId: inquiry.id,
      status: inquiry.status,
      processingStatus: inquiry.processingStatus,
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigKey: inquiry.businessConfigKey,
      businessConfigVersion: inquiry.businessConfigVersion,
      source: inquiry.source,
      channel: inquiry.channel
    },
    occurredAt: timestamp,
    createdAt: timestamp
  };
}

function buildDuplicateDetectedEvent(
  inboundMessage: InboundMessage,
  inquiry: InquiryRecord,
  duplicate: DuplicateCheckResult,
  nextTimestamp: () => Date
): CreateInquiryEventRepositoryInput {
  const timestamp = nextTimestamp();
  const actorType = actorTypeForSource(inboundMessage.source);

  return {
    inquiryId: inquiry.id,
    eventType: "duplicate_detected",
    source: inboundMessage.source,
    actorType,
    actorId: null,
    ...businessConfigSnapshotFromInquiry(inquiry),
    metadata: {
      disposition: duplicate.disposition,
      matchType: duplicate.matchType,
      matchedInquiryId: inquiry.id,
      channel: inboundMessage.channel,
      channelMessageId: requireString(
        inboundMessage.channelMessageId ?? inquiry.channelMessageId,
        "Exact duplicate event requires a channel message id."
      ),
      matchedOn: ["channel", "channel_message_id"],
      checkedAt: duplicate.checkedAt.toISOString(),
      actorType
    },
    occurredAt: timestamp,
    createdAt: timestamp
  };
}

function buildDuplicateSuspectedEvent(
  inboundMessage: InboundMessage,
  inquiry: InquiryRecord,
  duplicate: DuplicateCheckResult,
  nextTimestamp: () => Date
): CreateInquiryEventRepositoryInput {
  const timestamp = nextTimestamp();
  const actorType = actorTypeForSource(inboundMessage.source);

  return {
    inquiryId: inquiry.id,
    eventType: "duplicate_suspected",
    source: inboundMessage.source,
    actorType,
    actorId: null,
    ...businessConfigSnapshotFromInquiry(inquiry),
    metadata: {
      disposition: duplicate.disposition,
      matchType: duplicate.matchType,
      candidateInquiryId: inquiry.id,
      matchedInquiryId: requireString(
        duplicate.matchedInquiryId,
        "Duplicate suspected event requires a matched inquiry id."
      ),
      reason: requireString(
        duplicate.reason,
        "Duplicate suspected event requires a duplicate reason."
      ),
      windowMs: requireNumber(
        duplicate.windowMs,
        "Duplicate suspected event requires a duplicate window."
      ),
      channel: inboundMessage.channel,
      matchedOn: [
        "channel",
        "sender_identity",
        "normalized_message_hash",
        "received_at_window"
      ],
      checkedAt: duplicate.checkedAt.toISOString(),
      actorType
    },
    occurredAt: timestamp,
    createdAt: timestamp
  };
}

function businessConfigSnapshotFromInquiry(inquiry: InquiryRecord) {
  return {
    businessConfigVersionId: inquiry.businessConfigVersionId,
    businessConfigKey: inquiry.businessConfigKey,
    businessConfigVersion: inquiry.businessConfigVersion
  };
}

function actorTypeForSource(source: InboundMessage["source"]): InquiryEventActorType {
  return source === "manual_entry" || source === "simulated_sample" ? "staff" : "channel";
}

function hashNormalizedMessage(normalizedMessage: string) {
  return createHash("sha256").update(normalizedMessage).digest("hex");
}

function createEventTimestampFactory(baseTimestamp: Date) {
  let offsetMs = 0;

  return () => new Date(baseTimestamp.getTime() + offsetMs++);
}

function requireString(value: string | null | undefined, message: string) {
  if (!value) {
    throw new Error(message);
  }

  return value;
}

function requireNumber(value: number | null | undefined, message: string) {
  if (value === null || value === undefined) {
    throw new Error(message);
  }

  return value;
}

function isChannelMessageIdUniqueConstraintError(error: unknown) {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    (error as { code?: unknown }).code !== "P2002"
  ) {
    return false;
  }

  const target = (error as { meta?: { target?: unknown } }).meta?.target;

  return (
    Array.isArray(target) &&
    target.includes("channel") &&
    target.includes("channelMessageId")
  );
}

function isPrismaEventRepository(repository: InquiryEventRepository) {
  return (
    "backend" in repository &&
    (repository as { backend?: unknown }).backend === "prisma"
  );
}
