import { getConfigurationRepository } from "../configuration/repository";
import {
  ConfigurationValidationError,
  type ConfigurationRepository
} from "../configuration/types";
import type { BusinessConfiguration } from "../configuration/schema";
import { getInquiryRepository, resetFallbackInquiryRepositoryForTests } from "../inquiries/repository";
import type { AttachmentReferenceRecord, InquiryRecord, InquiryRepository } from "../inquiries/types";
import {
  getInquiryEventRepository,
  resetFallbackInquiryEventRepositoryForTests
} from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRepository
} from "../status-audit/types";
import {
  getAiQualificationRepository,
  resetFallbackAiQualificationRepositoryForTests
} from "./repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput,
  type AiQualificationResultRecord,
  type AiQualificationRiskFlag,
  type AiSuggestedNextStepKind
} from "./schema";
import {
  AiQualificationConflictError,
  AiQualificationNotFoundError,
  type AiQualificationValidationResult,
  validateAndSaveAiQualificationOutput
} from "./service";
import type { AiQualificationRepository } from "./types";

const BOUNDED_INQUIRY_TEXT_MAX_LENGTH = 2_000;
const BOUNDED_GUIDANCE_TEXT_MAX_LENGTH = 500;
const DEFAULT_GUIDANCE_CONFIDENCE = 0.82;

export type FollowUpGuidanceKind = AiSuggestedNextStepKind;

export type FollowUpGuidanceSafetyDisposition =
  | "accepted_customer_prompt"
  | "accepted_internal_note"
  | "downgraded_to_internal_note"
  | "rejected_unsafe";

export type ReferencedMissingField = {
  fieldKey: string;
  label: string;
  requiredBySnapshotId: string;
};

export type SafeFollowUpGuidanceReadiness = {
  isComplete: boolean;
  followUpReady: boolean;
  commitmentReady: boolean;
};

export type SafeFollowUpGuidanceCandidate = {
  suggestedNextStep: string;
  guidanceKind: FollowUpGuidanceKind;
  guidanceRationale: string;
  guidanceConfidence?: number;
  appliedGuidanceKeys?: string[];
  referencedMissingFields: ReferencedMissingField[];
  safetyDisposition: FollowUpGuidanceSafetyDisposition;
  unsafeCommitmentCategoriesAvoided: string[];
  riskFlags?: AiQualificationRiskFlag[];
  reviewReasonKeys?: string[];
};

export type SafeFollowUpGuidanceAdapterInput = {
  inquiry: InquiryRecord;
  businessConfig: BusinessConfiguration;
  businessConfigVersionId: string;
  currentAiResult: AiQualificationResultRecord;
  referencedMissingFields: ReferencedMissingField[];
  approvedResponseGuidance: BusinessConfiguration["approvedResponseGuidance"];
  prohibitedCommitments: string[];
  readiness: SafeFollowUpGuidanceReadiness;
  messageText: string;
  sender: {
    name: string | null;
    identifier: string | null;
  };
  channel: InquiryRecord["channel"];
  attachmentReferences: AttachmentReferenceRecord[];
};

export interface SafeFollowUpGuidanceAdapter {
  generateGuidance(
    input: SafeFollowUpGuidanceAdapterInput
  ): Promise<SafeFollowUpGuidanceCandidate>;
}

export type GenerateSafeFollowUpGuidanceForInquiryOptions = {
  adapter?: SafeFollowUpGuidanceAdapter;
  actorType?: CreateInquiryEventRepositoryInput["actorType"];
  actorId?: string | null;
  actorLabel?: string | null;
};

export type SafeFollowUpGuidanceServiceDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
  aiQualificationRepository?: AiQualificationRepository;
  adapter?: SafeFollowUpGuidanceAdapter;
};

export type ReviewableGuidanceResult = {
  resultId: string;
  sourceAiResultId: string;
  validationStatus: AiQualificationResultRecord["validationStatus"];
  runStatus: "accepted" | "rejected" | "failed";
  createdTime: string;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  suggestedNextStep: AiQualificationResultRecord["suggestedNextStep"];
  guidanceKind: FollowUpGuidanceKind | null;
  referencedMissingFields: ReferencedMissingField[];
  approvalRequired: true;
  approvalReasonKeys: string[];
  safetyDisposition: FollowUpGuidanceSafetyDisposition;
  unsafeCommitmentCategoriesAvoided: string[];
  riskFlagKeys: string[];
  primaryCategoryKey: string | null;
  missingFieldKeys: string[];
  missingFieldLabels: string[];
  readiness: SafeFollowUpGuidanceReadiness;
  currentInquiryStatus: InquiryRecord["status"];
  isCurrentAfterSave: boolean;
  staleComparedToCurrentResult: boolean;
  failureReason: AiQualificationResultRecord["failureReason"];
  validationIssues: AiQualificationResultRecord["validationIssues"];
};

export type GenerateSafeFollowUpGuidanceResult = {
  inquiry: InquiryRecord;
  aiQualification: AiQualificationResultRecord;
  validation: AiQualificationValidationResult;
  readiness: SafeFollowUpGuidanceReadiness;
  followUpGuidance: ReviewableGuidanceResult;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
};

export type SafeFollowUpGuidanceMappingResult = {
  output: AiQualificationOutput;
  metadata: {
    guidanceKind: FollowUpGuidanceKind;
    referencedMissingFields: ReferencedMissingField[];
    appliedGuidanceKeys: string[];
    safetyDisposition: FollowUpGuidanceSafetyDisposition;
    unsafeCommitmentCategoriesAvoided: string[];
  };
};

let testDependencies: SafeFollowUpGuidanceServiceDependencies | null = null;

export class SafeFollowUpGuidanceNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeFollowUpGuidanceNotFoundError";
  }
}

export class SafeFollowUpGuidanceConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeFollowUpGuidanceConflictError";
  }
}

export async function generateSafeFollowUpGuidanceForInquiry(
  inquiryId: string,
  options: GenerateSafeFollowUpGuidanceForInquiryOptions = {},
  dependencies: SafeFollowUpGuidanceServiceDependencies = {}
): Promise<GenerateSafeFollowUpGuidanceResult> {
  const resolved = resolveDependencies(dependencies);
  const inquiry = await resolved.inquiryRepository.findById(inquiryId);

  if (!inquiry) {
    throw new SafeFollowUpGuidanceNotFoundError(`Inquiry not found: ${inquiryId}.`);
  }

  const storedConfig = await resolved.configRepository.getVersion(
    inquiry.businessConfigKey,
    inquiry.businessConfigVersion
  );

  if (!storedConfig || storedConfig.id !== inquiry.businessConfigVersionId) {
    throw new SafeFollowUpGuidanceConflictError(
      `Inquiry configuration snapshot could not be loaded: ${inquiry.businessConfigKey}@${inquiry.businessConfigVersion}.`
    );
  }

  const currentResult = await resolved.aiQualificationRepository.findCurrentByInquiryId(inquiryId);
  const acceptedCurrentResult = requireEligibleCurrentResult(
    currentResult,
    inquiry,
    storedConfig.config
  );
  const referencedMissingFields = referencedMissingFieldsForResult(
    acceptedCurrentResult,
    storedConfig.config,
    storedConfig.id
  );
  const readiness = computeGuidanceReadiness(acceptedCurrentResult, storedConfig.config);
  const prohibitedCommitments = configuredProhibitedCommitments(storedConfig.config);
  const adapter = options.adapter ?? resolved.adapter;
  const candidate = await adapter.generateGuidance({
    inquiry,
    businessConfig: storedConfig.config,
    businessConfigVersionId: storedConfig.id,
    currentAiResult: acceptedCurrentResult,
    referencedMissingFields,
    approvedResponseGuidance: storedConfig.config.approvedResponseGuidance,
    prohibitedCommitments,
    readiness,
    messageText: boundInquiryText(inquiry.normalizedMessage || inquiry.originalMessage),
    sender: {
      name: inquiry.senderName,
      identifier: inquiry.senderIdentifier
    },
    channel: inquiry.channel,
    attachmentReferences: inquiry.attachmentReferences
  });
  const mapping = mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
    acceptedCurrentResult,
    candidate,
    storedConfig.config
  );

  try {
    await requireCurrentResultUnchanged(
      resolved.aiQualificationRepository,
      inquiryId,
      acceptedCurrentResult.id
    );

    const result = await validateAndSaveAiQualificationOutput(
      {
        inquiryId,
        candidateOutput: mapping.output,
        candidateSource: "ai_adapter",
        actorType: options.actorType ?? "system",
        actorId: options.actorId ?? "follow-up-guidance-service",
        actorLabel: options.actorLabel ?? "Follow-up guidance service",
        suppressStatusMutation: true,
        auditReadiness: readiness,
        auditGuidance: {
          sourceAiResultId: acceptedCurrentResult.id,
          guidanceKind: mapping.metadata.guidanceKind,
          appliedGuidanceKeys: mapping.metadata.appliedGuidanceKeys,
          missingFieldKeys: mapping.metadata.referencedMissingFields.map((field) => field.fieldKey),
          missingFieldLabels: mapping.metadata.referencedMissingFields.map((field) => field.label),
          safetyDisposition: mapping.metadata.safetyDisposition,
          unsafeCommitmentCategoriesAvoided:
            mapping.metadata.unsafeCommitmentCategoriesAvoided,
          outcome:
            mapping.metadata.safetyDisposition === "rejected_unsafe" ? "rejected" : "accepted",
          staleCurrentDecision: "unchanged"
        },
        expectedCurrentResultId: acceptedCurrentResult.id
      },
      {
        inquiryRepository: resolved.inquiryRepository,
        configRepository: resolved.configRepository,
        eventRepository: resolved.eventRepository,
        aiQualificationRepository: resolved.aiQualificationRepository
      }
    );
    const currentAfterSave = await resolved.aiQualificationRepository.findCurrentByInquiryId(
      inquiryId
    );
    const followUpGuidance = toReviewableGuidanceResult({
      aiQualification: result.aiQualification,
      inquiry: result.inquiry,
      readiness,
      sourceAiResultId: acceptedCurrentResult.id,
      metadata: mapping.metadata,
      isCurrentAfterSave: currentAfterSave?.id === result.aiQualification.id,
      staleComparedToCurrentResult: currentAfterSave?.id !== result.aiQualification.id
    });

    return {
      ...result,
      readiness,
      followUpGuidance,
      businessConfigVersionId: storedConfig.id,
      businessConfigKey: storedConfig.config.businessConfigKey,
      businessConfigVersion: storedConfig.config.businessConfigVersion
    };
  } catch (error) {
    if (error instanceof AiQualificationNotFoundError) {
      throw new SafeFollowUpGuidanceNotFoundError(error.message);
    }

    if (error instanceof AiQualificationConflictError) {
      throw new SafeFollowUpGuidanceConflictError(error.message);
    }

    throw error;
  }
}

export function mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
  baseResult: AiQualificationResultRecord,
  candidate: SafeFollowUpGuidanceCandidate,
  config: BusinessConfiguration
): SafeFollowUpGuidanceMappingResult {
  if (baseResult.validationStatus !== "accepted" || !baseResult.primaryCategoryKey) {
    throw new SafeFollowUpGuidanceConflictError("guidance_input_required: accepted extraction required.");
  }

  const referencedMissingFields = referencedMissingFieldsForResult(
    baseResult,
    config,
    baseResult.businessConfigVersionId
  );
  assertReferencedMissingFieldsMatch(candidate.referencedMissingFields, referencedMissingFields);
  const appliedGuidanceKeys = stableUnique(candidate.appliedGuidanceKeys ?? []);
  assertAppliedGuidanceKeysKnown(appliedGuidanceKeys, config);
  const candidateUnsafeCategories = findUnsafeCommitmentCategories(
    candidate.suggestedNextStep,
    config
  );
  const unsafeCommitmentCategoriesAvoided = stableUnique([
    ...candidate.unsafeCommitmentCategoriesAvoided,
    ...candidateUnsafeCategories
  ]);
  let safetyDisposition = candidate.safetyDisposition;
  let guidanceKind = candidate.guidanceKind;
  let suggestedText = boundGuidanceText(candidate.suggestedNextStep);

  if (candidateUnsafeCategories.length > 0 && candidate.guidanceKind === "customer_follow_up_prompt") {
    safetyDisposition = "downgraded_to_internal_note";
    guidanceKind = "internal_note";
    suggestedText = buildSafeInternalNote(referencedMissingFields);
  } else if (candidateUnsafeCategories.length > 0) {
    safetyDisposition = "rejected_unsafe";
  } else if (candidate.safetyDisposition === "rejected_unsafe") {
    throw new SafeFollowUpGuidanceConflictError(
      "guidance_input_required: rejected unsafe guidance must include a configured unsafe commitment."
    );
  } else if (candidate.safetyDisposition === "downgraded_to_internal_note") {
    safetyDisposition = "downgraded_to_internal_note";
    guidanceKind = "internal_note";
    suggestedText = buildSafeInternalNote(referencedMissingFields);
  } else if (candidate.guidanceKind === "internal_note") {
    safetyDisposition = "accepted_internal_note";
  } else {
    safetyDisposition = "accepted_customer_prompt";
  }

  if (safetyDisposition !== "rejected_unsafe") {
    assertGuidanceTextReferencesMissingFields(suggestedText, referencedMissingFields);
  }

  const riskFlags = dedupeRiskFlags([
    ...baseResult.riskFlags,
    ...(candidate.riskFlags ?? []),
    ...riskFlagsFromReviewKeys(candidate.reviewReasonKeys ?? [], config, candidate.guidanceRationale)
  ]);
  const confidence = boundedConfidence(candidate.guidanceConfidence ?? baseResult.confidence);

  return {
    output: {
      contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
      primaryCategoryKey: baseResult.primaryCategoryKey,
      secondaryTagKeys: baseResult.secondaryTagKeys,
      extractedFields: baseResult.extractedFields,
      missingFieldKeys: referencedMissingFields.map((field) => field.fieldKey),
      confidence,
      confidenceRationale: boundRequiredText(
        candidate.guidanceRationale,
        baseResult.confidenceRationale ?? "Safe follow-up guidance generated from current extraction."
      ),
      riskFlags,
      suggestedRoute: baseResult.suggestedRoute ?? {
        routeTargetKey: null,
        reason: "No prior advisory route was available for follow-up guidance.",
        confidence
      },
      humanReviewRequired: true,
      suggestedNextStep: {
        kind: guidanceKind,
        text: suggestedText,
        requiresStaffApproval: true
      }
    },
    metadata: {
      guidanceKind,
      referencedMissingFields,
      appliedGuidanceKeys,
      safetyDisposition,
      unsafeCommitmentCategoriesAvoided
    }
  };
}

export class ConfigSafeFollowUpGuidanceAdapter implements SafeFollowUpGuidanceAdapter {
  async generateGuidance(
    input: SafeFollowUpGuidanceAdapterInput
  ): Promise<SafeFollowUpGuidanceCandidate> {
    const missingFields = input.referencedMissingFields;
    const appliedGuidanceKeys = selectAppliedGuidanceKeys(input);
    const unsafeCommitmentCategoriesAvoided = findUnsafeCommitmentCategories(
      input.messageText,
      input.businessConfig
    );
    const reviewReasonKeys = unsafeCommitmentCategoriesAvoided.length > 0
      ? selectConfiguredReviewKeys(input.businessConfig)
      : [];

    if (missingFields.length > 0 && input.readiness.followUpReady) {
      return {
        suggestedNextStep: buildCustomerFollowUpPrompt(missingFields),
        guidanceKind: "customer_follow_up_prompt",
        guidanceRationale: guidanceRationale(input, "customer follow-up prompt"),
        guidanceConfidence: DEFAULT_GUIDANCE_CONFIDENCE,
        appliedGuidanceKeys,
        referencedMissingFields: missingFields,
        safetyDisposition: "accepted_customer_prompt",
        unsafeCommitmentCategoriesAvoided,
        riskFlags: [],
        reviewReasonKeys
      };
    }

    return {
      suggestedNextStep: buildSafeInternalNote(missingFields),
      guidanceKind: "internal_note",
      guidanceRationale: guidanceRationale(input, "internal note"),
      guidanceConfidence: DEFAULT_GUIDANCE_CONFIDENCE,
      appliedGuidanceKeys,
      referencedMissingFields: missingFields,
      safetyDisposition: "accepted_internal_note",
      unsafeCommitmentCategoriesAvoided,
      riskFlags: [],
      reviewReasonKeys
    };
  }
}

export function setSafeFollowUpGuidanceServiceDependenciesForTests(
  dependencies: SafeFollowUpGuidanceServiceDependencies
) {
  testDependencies = dependencies;
}

export function resetSafeFollowUpGuidanceServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
  resetFallbackAiQualificationRepositoryForTests();
}

function requireEligibleCurrentResult(
  currentResult: AiQualificationResultRecord | null,
  inquiry: InquiryRecord,
  config: BusinessConfiguration
): AiQualificationResultRecord & { primaryCategoryKey: string } {
  const categoryKeys = new Set(config.categories.map((category) => category.key));

  if (
    !currentResult ||
    currentResult.validationStatus !== "accepted" ||
    !currentResult.primaryCategoryKey ||
    currentResult.businessConfigVersionId !== inquiry.businessConfigVersionId ||
    currentResult.businessConfigKey !== inquiry.businessConfigKey ||
    currentResult.businessConfigVersion !== inquiry.businessConfigVersion ||
    !categoryKeys.has(currentResult.primaryCategoryKey) ||
    currentResult.extractedFields.length === 0
  ) {
    throw new SafeFollowUpGuidanceConflictError(
      "guidance_input_required: current accepted post-extraction AI result is required before follow-up guidance."
    );
  }

  return currentResult as AiQualificationResultRecord & { primaryCategoryKey: string };
}

function referencedMissingFieldsForResult(
  result: AiQualificationResultRecord,
  config: BusinessConfiguration,
  businessConfigVersionId: string
) {
  const fieldDefinitionByKey = new Map(
    config.fieldDefinitions.map((field) => [field.key, field] as const)
  );
  const missingFieldKeySet = new Set(result.missingFieldKeys);
  const requiredFieldKeys =
    config.requiredFieldRules.find((rule) => rule.categoryKey === result.primaryCategoryKey)
      ?.fieldKeys ?? [];
  const stableMissingFieldKeys = [
    ...requiredFieldKeys
      .filter((fieldKey) => missingFieldKeySet.has(fieldKey)),
    ...config.fieldDefinitions
      .map((field) => field.key)
      .filter(
        (fieldKey) => missingFieldKeySet.has(fieldKey) && !requiredFieldKeys.includes(fieldKey)
      ),
    ...result.missingFieldKeys
      .filter((fieldKey) => !fieldDefinitionByKey.has(fieldKey))
      .sort()
  ];
  const referenced = stableMissingFieldKeys.map((fieldKey) => {
    const field = fieldDefinitionByKey.get(fieldKey);

    if (!field) {
      throw new SafeFollowUpGuidanceConflictError(
        "guidance_input_required: current AI result references missing fields outside the inquiry configuration snapshot."
      );
    }

    return {
      fieldKey,
      label: field.label,
      requiredBySnapshotId: businessConfigVersionId
    };
  });

  return referenced;
}

function assertReferencedMissingFieldsMatch(
  candidateFields: ReferencedMissingField[],
  expectedFields: ReferencedMissingField[]
) {
  const candidateByKey = new Map(candidateFields.map((field) => [field.fieldKey, field]));

  if (
    candidateByKey.size !== candidateFields.length ||
    candidateByKey.size !== expectedFields.length
  ) {
    throw new SafeFollowUpGuidanceConflictError(
      "guidance_input_required: guidance missing-field references must match the current AI result."
    );
  }

  for (const expected of expectedFields) {
    const candidate = candidateByKey.get(expected.fieldKey);

    if (
      !candidate ||
      candidate.label !== expected.label ||
      candidate.requiredBySnapshotId !== expected.requiredBySnapshotId
    ) {
      throw new SafeFollowUpGuidanceConflictError(
        "guidance_input_required: guidance missing-field references must match the inquiry configuration snapshot."
      );
    }
  }
}

function assertAppliedGuidanceKeysKnown(keys: string[], config: BusinessConfiguration) {
  const configuredKeys = new Set(config.approvedResponseGuidance.map((guidance) => guidance.key));
  const unknownKey = keys.find((key) => !configuredKeys.has(key));

  if (unknownKey) {
    throw new SafeFollowUpGuidanceConflictError(
      `guidance_input_required: approved response guidance key '${unknownKey}' is not in the inquiry configuration snapshot.`
    );
  }
}

function assertGuidanceTextReferencesMissingFields(
  text: string,
  missingFields: ReferencedMissingField[]
) {
  const normalized = text.toLowerCase();
  const missingLabel = missingFields.find(
    (field) => !normalized.includes(field.label.toLowerCase())
  );

  if (missingLabel) {
    throw new SafeFollowUpGuidanceConflictError(
      `guidance_input_required: guidance text must mention missing field '${missingLabel.label}'.`
    );
  }
}

async function requireCurrentResultUnchanged(
  aiQualificationRepository: AiQualificationRepository,
  inquiryId: string,
  expectedResultId: string
) {
  const currentResult = await aiQualificationRepository.findCurrentByInquiryId(inquiryId);

  if (currentResult?.id !== expectedResultId) {
    throw new SafeFollowUpGuidanceConflictError(
      "guidance_input_required: current AI result changed before follow-up guidance could be saved."
    );
  }
}

function computeGuidanceReadiness(
  result: AiQualificationResultRecord,
  config: BusinessConfiguration
): SafeFollowUpGuidanceReadiness {
  const isComplete = result.missingFieldKeys.length === 0;
  const coveredFieldKeys = new Set(
    result.extractedFields
      .filter((field) => fieldCoversRequiredField(field, config))
      .map((field) => field.fieldKey)
  );
  const hasRequestContext = [
    "needs_or_issue_description",
    "request_type",
    "equipment_or_area",
    "current_stage"
  ].some((fieldKey) => coveredFieldKeys.has(fieldKey));
  const followUpReady = hasRequestContext;
  const hasUnsafeCommitmentRisk = result.riskFlags.some((riskFlag) =>
    /commitment|technical|commercial|urgent|sensitive|estimate|procurement|compliance/.test(
      `${riskFlag.riskKey} ${riskFlag.holdReasonKey ?? ""}`.toLowerCase()
    )
  );

  return {
    isComplete,
    followUpReady,
    commitmentReady:
      isComplete &&
      !result.enforcedHumanReviewRequired &&
      result.riskFlags.length === 0 &&
      !hasUnsafeCommitmentRisk
  };
}

function fieldCoversRequiredField(
  field: AiQualificationOutput["extractedFields"][number],
  config: BusinessConfiguration
) {
  if (field.valueMode === "provided") {
    const definition = config.fieldDefinitions.find((item) => item.key === field.fieldKey);

    return Boolean(
      definition &&
      hasProvidedFieldValue(field.value) &&
      fieldValueMatchesType(field.value, definition.type) &&
      field.confidence >= config.confidencePolicy.staffReviewBelowConfidence
    );
  }

  return field.valueMode === "not_applicable" && hasRequiredText(field.rationale);
}

function configuredProhibitedCommitments(config: BusinessConfiguration) {
  const commitments = config.approvedResponseGuidance.flatMap(
    (guidance) => guidance.prohibitedCommitments
  );

  if (commitments.length === 0) {
    throw new SafeFollowUpGuidanceConflictError(
      "guidance_input_required: approved response guidance must include prohibited commitments."
    );
  }

  return stableUnique(commitments);
}

function selectAppliedGuidanceKeys(input: SafeFollowUpGuidanceAdapterInput) {
  const preferredKeys = input.referencedMissingFields.length > 0
    ? ["ask_missing_details", "ask_service_context"]
    : ["internal_next_step", "route_for_staff_review"];
  const keys = input.approvedResponseGuidance
    .filter((guidance) => preferredKeys.includes(guidance.key))
    .map((guidance) => guidance.key);

  if (keys.length === 0) {
    throw new SafeFollowUpGuidanceConflictError(
      `guidance_input_required: approved response guidance must include one of ${preferredKeys.join(", ")}.`
    );
  }

  return keys;
}

function buildCustomerFollowUpPrompt(missingFields: ReferencedMissingField[]) {
  const labelList = humanList(missingFields.map((field) => field.label));

  return boundGuidanceText(
    `Could you share ${labelList} so staff can review the request before any customer commitment?`
  );
}

function buildSafeInternalNote(missingFields: ReferencedMissingField[]) {
  if (missingFields.length > 0) {
    return boundGuidanceText(
      `Staff should review missing ${humanList(missingFields.map((field) => field.label))} before customer follow-up.`
    );
  }

  return "Record has the configured details needed for follow-up, but staff approval is still required before any customer commitment.";
}

function guidanceRationale(input: SafeFollowUpGuidanceAdapterInput, kind: string) {
  const appliedKeys = selectAppliedGuidanceKeys(input);

  return boundRequiredText(
    `Generated a ${kind} from snapshotted approved guidance ${appliedKeys.join(", ")} and configured missing-field labels.`,
    "Generated safe follow-up guidance from snapshotted configuration."
  );
}

function riskFlagsFromReviewKeys(
  reviewReasonKeys: string[],
  config: BusinessConfiguration,
  rationale: string
): AiQualificationRiskFlag[] {
  const holdReasonKeys = new Set(config.holdReasons.map((reason) => reason.key));
  const escalationRuleByKey = new Map(
    config.escalationRules.map((rule) => [rule.key, rule] as const)
  );

  return stableUnique(reviewReasonKeys).flatMap((key) => {
    const escalationRule = escalationRuleByKey.get(key);
    const holdReasonKey = escalationRule?.holdReasonKey ?? (holdReasonKeys.has(key) ? key : null);

    if (!escalationRule && !holdReasonKeys.has(key)) {
      throw new SafeFollowUpGuidanceConflictError(
        `guidance_input_required: review reason key '${key}' is not in the inquiry configuration snapshot.`
      );
    }

    return [{
      riskKey: key,
      holdReasonKey,
      severity: riskSeverityForKey(key),
      evidence: boundRequiredText(rationale, "Follow-up guidance requires staff review.")
    }];
  });
}

function selectConfiguredReviewKeys(config: BusinessConfiguration) {
  const configuredKeys = new Set([
    ...config.escalationRules.map((rule) => rule.key),
    ...config.holdReasons.map((reason) => reason.key)
  ]);

  return [
    "commitment_review",
    "estimate_commitment_review",
    "technical_or_commercial_review",
    "commitment_requested"
  ].filter((key) => configuredKeys.has(key));
}

function findUnsafeCommitmentCategories(text: string, config: BusinessConfiguration) {
  const normalized = text.toLowerCase();
  const configuredCategories = config.approvedResponseGuidance.flatMap((guidance) =>
    guidance.prohibitedCommitments.filter((commitment) =>
      normalized.includes(commitment.toLowerCase())
    )
  );
  const commonCategories = COMMON_UNSAFE_COMMITMENT_PATTERNS
    .filter(({ pattern }) => pattern.test(normalized))
    .map(({ category }) => category);

  return stableUnique([...configuredCategories, ...commonCategories]).sort();
}

const COMMON_UNSAFE_COMMITMENT_PATTERNS = [
  { category: "quote", pattern: /\b(?:quote|estimate|price guarantee|pricing guarantee)\b/i },
  { category: "installation date", pattern: /\b(?:installation date|install(?:ed)? by|by friday)\b/i },
  { category: "technical advice", pattern: /\btechnical advice\b/i },
  { category: "procurement", pattern: /\bprocurement\b/i },
  { category: "service resolution", pattern: /\bservice resolution\b/i },
  { category: "technician availability", pattern: /\b(?:technician|tech|crew|installer)\s+(?:is|are|will be|can be|can come|available|coming|come|arrive|be there)\b/i },
  { category: "repair outcome", pattern: /\b(?:we\s+)?(?:will|can|definitely)\s+(?:fix|repair|resolve)\b|\b(?:fix|repair|resolution)\s+(?:is\s+)?(?:guaranteed|certain|confirmed)\b/i },
  { category: "availability guarantee", pattern: /\b(?:availability guarantee|definite availability|the part is available)\b/i },
  { category: "same-day repair", pattern: /\b(?:same-day repair|same day repair|same-day service|same day service)\b/i },
  { category: "diagnosis", pattern: /\bdiagnos(?:is|e|ed)\b/i },
  { category: "warranty decision", pattern: /\bwarranty decision\b/i },
  { category: "arrival time promise", pattern: /\b(?:arrival time|will arrive)\b/i },
  { category: "design decision", pattern: /\bdesign decision\b/i },
  { category: "compliance decision", pattern: /\bcompliance decision\b/i },
  { category: "guaranteed outcome", pattern: /\b(?:we can definitely|guaranteed|guarantee)\b/i }
];

function dedupeRiskFlags(riskFlags: AiQualificationRiskFlag[]) {
  const deduped = new Map<string, AiQualificationRiskFlag>();

  for (const riskFlag of riskFlags) {
    deduped.set(riskFlag.riskKey, riskFlag);
  }

  return [...deduped.values()];
}

function riskSeverityForKey(key: string): AiQualificationRiskFlag["severity"] {
  if (key.includes("urgent") || key.includes("escalation")) {
    return "high";
  }

  if (key.includes("commitment") || key.includes("technical") || key.includes("estimate")) {
    return "medium";
  }

  return "low";
}

function hasProvidedFieldValue(value: AiQualificationOutput["extractedFields"][number]["value"]) {
  if (value === null) {
    return false;
  }

  if (typeof value === "string") {
    return value.trim().length > 0;
  }

  return typeof value === "boolean" || Number.isFinite(value);
}

function hasRequiredText(value: string | null) {
  return typeof value === "string" && value.trim().length > 0;
}

function fieldValueMatchesType(
  value: AiQualificationOutput["extractedFields"][number]["value"],
  fieldType: BusinessConfiguration["fieldDefinitions"][number]["type"]
) {
  if (!hasProvidedFieldValue(value)) {
    return false;
  }

  if (fieldType === "number") {
    return (
      (typeof value === "number" && Number.isFinite(value)) ||
      (typeof value === "string" && !Number.isNaN(Number(value.trim())))
    );
  }

  if (fieldType === "boolean") {
    return (
      typeof value === "boolean" ||
      (typeof value === "string" && ["true", "false"].includes(value.trim().toLowerCase()))
    );
  }

  if (fieldType === "date") {
    return typeof value === "string" && !Number.isNaN(new Date(value.trim()).getTime());
  }

  return typeof value === "string";
}

function boundedConfidence(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_GUIDANCE_CONFIDENCE;
  }

  return Math.max(0, Math.min(1, value));
}

function boundInquiryText(value: string) {
  return value.slice(0, BOUNDED_INQUIRY_TEXT_MAX_LENGTH);
}

function boundGuidanceText(value: string) {
  return boundRequiredText(value, "Review this inquiry before customer follow-up.");
}

function boundRequiredText(value: string | null | undefined, fallback: string) {
  const text = typeof value === "string" ? value.trim() : "";
  return (text.length > 0 ? text : fallback).slice(0, BOUNDED_GUIDANCE_TEXT_MAX_LENGTH);
}

function humanList(values: string[]) {
  if (values.length <= 1) {
    return values[0] ?? "the missing details";
  }

  if (values.length === 2) {
    return `${values[0]} and ${values[1]}`;
  }

  return `${values.slice(0, -1).join(", ")}, and ${values.at(-1)}`;
}

function stableUnique(values: string[]) {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}

function toReviewableGuidanceResult(input: {
  aiQualification: AiQualificationResultRecord;
  inquiry: InquiryRecord;
  readiness: SafeFollowUpGuidanceReadiness;
  sourceAiResultId: string;
  metadata: SafeFollowUpGuidanceMappingResult["metadata"];
  isCurrentAfterSave: boolean;
  staleComparedToCurrentResult: boolean;
}): ReviewableGuidanceResult {
  const aiQualification = input.aiQualification;
  const missingFieldKeys = input.metadata.referencedMissingFields.map((field) => field.fieldKey);
  const missingFieldLabels = input.metadata.referencedMissingFields.map((field) => field.label);

  return {
    resultId: aiQualification.id,
    sourceAiResultId: input.sourceAiResultId,
    validationStatus: aiQualification.validationStatus,
    runStatus: aiQualification.validationStatus === "accepted" ? "accepted" : "rejected",
    createdTime: aiQualification.createdAt.toISOString(),
    businessConfigVersionId: aiQualification.businessConfigVersionId,
    businessConfigKey: aiQualification.businessConfigKey,
    businessConfigVersion: aiQualification.businessConfigVersion,
    suggestedNextStep: aiQualification.suggestedNextStep,
    guidanceKind: aiQualification.suggestedNextStep?.kind ?? input.metadata.guidanceKind,
    referencedMissingFields: input.metadata.referencedMissingFields,
    approvalRequired: true,
    approvalReasonKeys: aiQualification.reviewReasonKeys,
    safetyDisposition: input.metadata.safetyDisposition,
    unsafeCommitmentCategoriesAvoided: input.metadata.unsafeCommitmentCategoriesAvoided,
    riskFlagKeys: aiQualification.riskFlags.map((riskFlag) => riskFlag.riskKey),
    primaryCategoryKey: aiQualification.primaryCategoryKey,
    missingFieldKeys: aiQualification.missingFieldKeys.length > 0
      ? aiQualification.missingFieldKeys
      : missingFieldKeys,
    missingFieldLabels,
    readiness: input.readiness,
    currentInquiryStatus: input.inquiry.status,
    isCurrentAfterSave: input.isCurrentAfterSave,
    staleComparedToCurrentResult: input.staleComparedToCurrentResult,
    failureReason: aiQualification.failureReason,
    validationIssues: aiQualification.validationIssues
  };
}

function resolveDependencies(dependencies: SafeFollowUpGuidanceServiceDependencies) {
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
      aiQualificationRepository:
        dependencies.aiQualificationRepository ??
        testDependencies?.aiQualificationRepository ??
        getAiQualificationRepository(),
      adapter:
        dependencies.adapter ??
        testDependencies?.adapter ??
        new ConfigSafeFollowUpGuidanceAdapter()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new SafeFollowUpGuidanceConflictError(error.message);
    }

    throw error;
  }
}
