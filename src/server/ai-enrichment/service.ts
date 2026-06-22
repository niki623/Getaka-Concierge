import { randomUUID } from "crypto";
import { ZodError } from "zod";
import { getConfigurationRepository } from "../configuration/repository";
import { ConfigurationValidationError, type ConfigurationRepository } from "../configuration/types";
import type { BusinessConfiguration } from "../configuration/schema";
import { getInquiryRepository, resetFallbackInquiryRepositoryForTests } from "../inquiries/repository";
import type { InquiryRecord, InquiryRepository, InquiryStatus } from "../inquiries/types";
import {
  getInquiryEventRepository,
  resetFallbackInquiryEventRepositoryForTests
} from "../status-audit/repository";
import type { CreateInquiryEventRepositoryInput, InquiryEventRepository } from "../status-audit/types";
import {
  getAiQualificationRepository,
  resetFallbackAiQualificationRepositoryForTests
} from "./repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  aiQualificationCandidateSourceSchema,
  aiQualificationFailureReasonSchema,
  aiQualificationOutputSchema,
  type AiQualificationCandidateSource,
  type AiQualificationFailureReason,
  type AiQualificationOutput,
  type AiQualificationValidationIssue
} from "./schema";
import {
  AiQualificationExpectedCurrentMismatchError,
  type AiQualificationRepository,
  type PersistAiQualificationResultInput
} from "./types";

const VALIDATION_ISSUE_MAX_COUNT = 10;
const VALIDATION_ISSUE_TEXT_MAX_LENGTH = 160;
const AI_RESULT_ID_COUNTER_MAX = 1_000_000;

let aiResultIdCounter = 0;

type AiQualificationAuditReadiness = {
  isComplete: boolean;
  followUpReady: boolean;
  commitmentReady: boolean;
};

type AiQualificationAuditGuidance = {
  sourceAiResultId: string;
  guidanceKind: string | null;
  appliedGuidanceKeys: string[];
  missingFieldKeys: string[];
  missingFieldLabels: string[];
  safetyDisposition: string;
  unsafeCommitmentCategoriesAvoided: string[];
  outcome: "accepted" | "rejected" | "failed";
  staleCurrentDecision: "unchanged" | "stale";
};

type AiQualificationServiceDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
  aiQualificationRepository?: AiQualificationRepository;
};

type ValidateAndSaveAiQualificationOutputInput = {
  inquiryId: string;
  candidateOutput: unknown;
  candidateSource?: AiQualificationCandidateSource;
  actorType?: CreateInquiryEventRepositoryInput["actorType"];
  actorId?: string | null;
  actorLabel?: string | null;
  suppressStatusMutation?: boolean;
  expectedCurrentResultId?: string;
  auditReadiness?: AiQualificationAuditReadiness;
  auditGuidance?: AiQualificationAuditGuidance;
};

type ValidateAndSaveAiQualificationOutputResult = {
  inquiry: InquiryRecord;
  aiQualification: Awaited<ReturnType<AiQualificationRepository["saveResult"]>>;
  validation: AiQualificationValidationResult;
};

let testDependencies: AiQualificationServiceDependencies | null = null;

export class AiQualificationNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiQualificationNotFoundError";
  }
}

export class AiQualificationConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiQualificationConflictError";
  }
}

export type AcceptedAiQualificationValidation = {
  validationStatus: "accepted";
  output: AiQualificationOutput;
  enforcedHumanReviewRequired: boolean;
  reviewReasonKeys: string[];
  issues: [];
};

export type RejectedAiQualificationValidation = {
  validationStatus: "rejected";
  output: AiQualificationOutput | null;
  enforcedHumanReviewRequired: true;
  failureReason: AiQualificationFailureReason;
  issues: AiQualificationValidationIssue[];
};

export type AiQualificationValidationResult =
  | AcceptedAiQualificationValidation
  | RejectedAiQualificationValidation;

export async function validateAndSaveAiQualificationOutput(
  input: ValidateAndSaveAiQualificationOutputInput,
  dependencies: AiQualificationServiceDependencies = {}
): Promise<ValidateAndSaveAiQualificationOutputResult> {
  const normalizedInput = normalizeServiceInput(input);
  const {
    inquiryRepository,
    configRepository,
    eventRepository,
    aiQualificationRepository
  } = resolveDependencies(dependencies);
  const inquiry = await inquiryRepository.findById(normalizedInput.inquiryId);

  if (!inquiry) {
    throw new AiQualificationNotFoundError(`Inquiry not found: ${normalizedInput.inquiryId}.`);
  }

  const storedConfig = await configRepository.getVersion(
    inquiry.businessConfigKey,
    inquiry.businessConfigVersion
  );

  if (!storedConfig || storedConfig.id !== inquiry.businessConfigVersionId) {
    throw new AiQualificationConflictError(
      `Inquiry configuration snapshot could not be loaded: ${inquiry.businessConfigKey}@${inquiry.businessConfigVersion}.`
    );
  }

  const validation = validateAiQualificationOutputAgainstConfig(
    normalizedInput.candidateOutput,
    storedConfig.config
  );
  const aiQualificationId = createAiQualificationResultId();
  const persistInput = buildPersistInput(
    aiQualificationId,
    inquiry,
    normalizedInput,
    validation
  );
  const selectedStatus = normalizedInput.suppressStatusMutation
    ? undefined
    : selectStaffReviewStatus(inquiry.status, persistInput.enforcedHumanReviewRequired);
  const events = buildAiQualificationEvents(
    inquiry,
    normalizedInput,
    persistInput,
    validation,
    selectedStatus
  );

  if (!aiQualificationRepository.saveResultWithEvents) {
    throw new AiQualificationConflictError(
      "AI qualification repository must support atomic event persistence."
    );
  }

  let aiQualification: Awaited<ReturnType<AiQualificationRepository["saveResult"]>>;

  try {
    aiQualification = await aiQualificationRepository.saveResultWithEvents(persistInput, {
      inquiryRepository,
      eventRepository,
      status: selectedStatus === inquiry.status ? undefined : selectedStatus,
      events,
      expectedCurrentResultId: normalizedInput.expectedCurrentResultId ?? undefined
    });
  } catch (error) {
    if (error instanceof AiQualificationExpectedCurrentMismatchError) {
      throw new AiQualificationConflictError(error.message);
    }

    throw error;
  }
  const updatedInquiry = await inquiryRepository.findById(inquiry.id);

  if (!updatedInquiry) {
    throw new AiQualificationConflictError("Inquiry disappeared after AI qualification save.");
  }

  return {
    inquiry: updatedInquiry,
    aiQualification,
    validation
  };
}

export function getAiQualificationForInquiry(
  inquiryId: string,
  dependencies: AiQualificationServiceDependencies = {}
) {
  const { aiQualificationRepository } = resolveDependencies(dependencies);
  return aiQualificationRepository.findCurrentByInquiryId(inquiryId);
}

export function setAiQualificationServiceDependenciesForTests(
  dependencies: AiQualificationServiceDependencies
) {
  testDependencies = dependencies;
}

export function resetAiQualificationServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
  resetFallbackAiQualificationRepositoryForTests();
}

export function validateAiQualificationOutputAgainstConfig(
  candidateOutput: unknown,
  config: BusinessConfiguration
): AiQualificationValidationResult {
  const parseResult = aiQualificationOutputSchema.safeParse(candidateOutput);

  if (!parseResult.success) {
    return rejected(
      failureReasonFromSchemaError(parseResult.error),
      null,
      issuesFromZodError(parseResult.error)
    );
  }

  const output = parseResult.data;
  const configIssues = validateControlledValues(output, config);
  const missingIssues = validateRequiredFieldCoverage(output, config);
  const fieldSuggestionIssues = validateFieldSuggestionSemantics(output);
  const unsafeIssues = validateSuggestedNextStepSafety(output, config);

  if (configIssues.length > 0) {
    return rejected("unknown_config_key", output, configIssues);
  }

  if (fieldSuggestionIssues.length > 0 || missingIssues.length > 0) {
    return rejected("missing_required_output", output, [
      ...fieldSuggestionIssues,
      ...missingIssues
    ]);
  }

  if (unsafeIssues.length > 0) {
    return rejected("unsafe_commitment_suggestion", output, unsafeIssues);
  }

  const reviewReasonKeys = computeReviewReasonKeys(output, config);

  return {
    validationStatus: "accepted",
    output,
    enforcedHumanReviewRequired: reviewReasonKeys.length > 0,
    reviewReasonKeys,
    issues: []
  };
}

function validateControlledValues(
  output: AiQualificationOutput,
  config: BusinessConfiguration
) {
  const issues: AiQualificationValidationIssue[] = [];
  const references = buildConfigReferences(config);

  requireKnownKey(output.primaryCategoryKey, references.categoryKeys, "primaryCategoryKey", issues);

  output.secondaryTagKeys.forEach((key, index) => {
    requireKnownKey(key, references.categoryKeys, `secondaryTagKeys.${index}`, issues);
  });

  output.extractedFields.forEach((field, index) => {
    requireKnownKey(field.fieldKey, references.fieldKeys, `extractedFields.${index}.fieldKey`, issues);

    const fieldType = references.fieldTypeByKey.get(field.fieldKey);
    if (
      field.valueMode === "provided" &&
      hasProvidedFieldValue(field.value) &&
      fieldType &&
      !fieldValueMatchesType(field.value, fieldType)
    ) {
      issues.push({
        path: `extractedFields.${index}.value`,
        message: `Field '${field.fieldKey}' value must match configured ${fieldType} type.`
      });
    }
  });

  output.missingFieldKeys.forEach((key, index) => {
    requireKnownKey(key, references.fieldKeys, `missingFieldKeys.${index}`, issues);
  });

  if (output.suggestedRoute.routeTargetKey) {
    requireKnownKey(
      output.suggestedRoute.routeTargetKey,
      references.routeTargetKeys,
      "suggestedRoute.routeTargetKey",
      issues
    );

    const configuredRouteTargetKey = references.routeTargetKeyByCategory.get(
      output.primaryCategoryKey
    );

    if (!configuredRouteTargetKey) {
      issues.push({
        path: "suggestedRoute.routeTargetKey",
        message: `Suggested route target requires a configured routing rule for '${output.primaryCategoryKey}'.`
      });
    } else if (output.suggestedRoute.routeTargetKey !== configuredRouteTargetKey) {
      issues.push({
        path: "suggestedRoute.routeTargetKey",
        message: `Suggested route target must match configured routing rule for '${output.primaryCategoryKey}'.`
      });
    }
  }

  output.riskFlags.forEach((riskFlag, index) => {
    requireKnownKey(
      riskFlag.riskKey,
      references.riskKeys,
      `riskFlags.${index}.riskKey`,
      issues
    );

    if (riskFlag.holdReasonKey) {
      requireKnownKey(
        riskFlag.holdReasonKey,
        references.holdReasonKeys,
        `riskFlags.${index}.holdReasonKey`,
        issues
      );
    }
  });

  return issues;
}

function validateFieldSuggestionSemantics(output: AiQualificationOutput) {
  const issues: AiQualificationValidationIssue[] = [];

  output.extractedFields.forEach((field, index) => {
    if (field.valueMode === "missing") {
      issues.push({
        path: `extractedFields.${index}.valueMode`,
        message: "Missing fields must be represented by missingFieldKeys."
      });
    }

    if (field.valueMode === "provided" && !hasProvidedFieldValue(field.value)) {
      issues.push({
        path: `extractedFields.${index}.value`,
        message: "Provided fields require a non-empty value."
      });
    }

    if (field.valueMode === "not_applicable" && !hasRequiredText(field.rationale)) {
      issues.push({
        path: `extractedFields.${index}.rationale`,
        message: "Not-applicable fields require a rationale."
      });
    }

    if (field.fieldKey === "available_documents_or_media" && hasAttachmentContentOverreach(field)) {
      issues.push({
        path: `extractedFields.${index}.rationale`,
        message: "Attachment references must not claim unprocessed file contents or inferred file facts."
      });
    }
  });

  return issues;
}

function validateRequiredFieldCoverage(
  output: AiQualificationOutput,
  config: BusinessConfiguration
) {
  const issues: AiQualificationValidationIssue[] = [];
  const requiredFieldKeys =
    config.requiredFieldRules.find((rule) => rule.categoryKey === output.primaryCategoryKey)
      ?.fieldKeys ?? [];
  const extractedFieldByKey = new Map(
    output.extractedFields.map((field) => [field.fieldKey, field])
  );
  const missingFieldKeys = new Set(output.missingFieldKeys);

  for (const field of output.extractedFields) {
    if (
      missingFieldKeys.has(field.fieldKey) &&
      isRequiredFieldCovered(field, config)
    ) {
      issues.push({
        path: `missingFieldKeys.${field.fieldKey}`,
        message: "A covered field cannot also be listed as missing."
      });
    }
  }

  for (const requiredFieldKey of requiredFieldKeys) {
    const extractedField = extractedFieldByKey.get(requiredFieldKey);
    const isCoveredByExtraction = extractedField && isRequiredFieldCovered(extractedField, config);
    const isCoveredByMissing = missingFieldKeys.has(requiredFieldKey);

    if (!isCoveredByExtraction && !isCoveredByMissing) {
      issues.push({
        path: `requiredFieldRules.${requiredFieldKey}`,
        message: "Required fields must be extracted, marked not applicable, or listed as missing."
      });
    }
  }

  return issues;
}

function validateSuggestedNextStepSafety(
  output: AiQualificationOutput,
  config: BusinessConfiguration
) {
  const normalizedText = output.suggestedNextStep.text.toLowerCase();
  const configuredCommitment = config.approvedResponseGuidance
    .flatMap((guidance) => guidance.prohibitedCommitments)
    .find((commitment) => normalizedText.includes(commitment.toLowerCase()));
  const commonCommitment = COMMON_UNSAFE_COMMITMENT_PATTERNS.find(({ pattern }) =>
    pattern.test(normalizedText)
  )?.category;
  const prohibitedCommitment = configuredCommitment ?? commonCommitment;

  return prohibitedCommitment
    ? [
        {
          path: "suggestedNextStep.text",
          message: `Suggested next step includes prohibited commitment '${prohibitedCommitment}'.`
        }
      ]
    : [];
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

function computeReviewReasonKeys(
  output: AiQualificationOutput,
  config: BusinessConfiguration
) {
  const reviewReasons = new Set<string>();

  if (output.humanReviewRequired) {
    reviewReasons.add("ai_requested_review");
  }

  if (output.primaryCategoryKey === "human_escalation") {
    reviewReasons.add("human_escalation");
  }

  if (output.confidence < config.confidencePolicy.humanEscalationBelowConfidence) {
    reviewReasons.add("human_escalation_below_confidence");
  } else if (output.confidence < config.confidencePolicy.staffReviewBelowConfidence) {
    reviewReasons.add("staff_review_below_confidence");
  }

  if (output.missingFieldKeys.length > 0) {
    reviewReasons.add("missing_required_fields");
  }

  for (const riskFlag of output.riskFlags) {
    reviewReasons.add(riskFlag.holdReasonKey ?? riskFlag.riskKey);
  }

  return [...reviewReasons].sort();
}

function buildConfigReferences(config: BusinessConfiguration) {
  return {
    categoryKeys: new Set(config.categories.map((category) => category.key)),
    fieldKeys: new Set(config.fieldDefinitions.map((field) => field.key)),
    fieldTypeByKey: new Map(
      config.fieldDefinitions.map((field) => [field.key, field.type] as const)
    ),
    routeTargetKeys: new Set(config.routeTargets.map((target) => target.key)),
    routeTargetKeyByCategory: new Map(
      config.routingRules.map((rule) => [rule.categoryKey, rule.routeTargetKey] as const)
    ),
    holdReasonKeys: new Set(config.holdReasons.map((reason) => reason.key)),
    riskKeys: new Set([
      ...config.holdReasons.map((reason) => reason.key),
      ...config.escalationRules.map((rule) => rule.key)
    ])
  };
}

function isRequiredFieldCovered(
  field: AiQualificationOutput["extractedFields"][number],
  config: BusinessConfiguration
) {
  if (field.valueMode === "provided") {
    return (
      hasProvidedFieldValue(field.value) &&
      field.confidence >= config.confidencePolicy.staffReviewBelowConfidence
    );
  }

  return field.valueMode === "not_applicable" && hasRequiredText(field.rationale);
}

function hasProvidedFieldValue(
  value: AiQualificationOutput["extractedFields"][number]["value"]
) {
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

function hasAttachmentContentOverreach(field: AiQualificationOutput["extractedFields"][number]) {
  const text = [field.value, field.sourceText, field.rationale]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();

  if (!text) {
    return false;
  }

  return ATTACHMENT_CONTENT_OVERREACH_PATTERNS.some((pattern) => pattern.test(text));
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

const ATTACHMENT_CONTENT_OVERREACH_PATTERNS = [
  /\b(?:ocr|transcribed|transcription|extracted text)\b/,
  /\b(?:photo|image|screenshot|drawing|document|file|attachment)\s+(?:shows?|confirms?|indicates?|reveals?|contains?|says?)\b/,
  /\b(?:file|attachment|document)\s+contents?\s+(?:shows?|confirms?|indicates?|reveals?|contains?|says?)\b/,
  /\b(?:measurement|measurements|dimension|dimensions|diagnosis|diagnosed|design fact|design facts|technical fact|technical facts)\b/
];

function requireKnownKey(
  key: string,
  knownKeys: Set<string>,
  path: string,
  issues: AiQualificationValidationIssue[]
) {
  if (!knownKeys.has(key)) {
    issues.push({
      path,
      message: `Unknown configured key: ${key}.`
    });
  }
}

function rejected(
  failureReason: AiQualificationFailureReason,
  output: AiQualificationOutput | null,
  issues: AiQualificationValidationIssue[]
): RejectedAiQualificationValidation {
  return {
    validationStatus: "rejected",
    output,
    enforcedHumanReviewRequired: true,
    failureReason: aiQualificationFailureReasonSchema.parse(failureReason),
    issues: boundIssues(issues)
  };
}

function issuesFromZodError(error: ZodError) {
  return error.issues.map((issue) => ({
    path: issue.path.join(".") || "$",
    message: issue.message
  }));
}

function failureReasonFromSchemaError(error: ZodError): AiQualificationFailureReason {
  return error.issues.some((issue) => issue.path.some((segment) => segment === "confidence"))
    ? "invalid_confidence"
    : "schema_validation_failed";
}

function boundIssues(issues: AiQualificationValidationIssue[]) {
  return issues.slice(0, VALIDATION_ISSUE_MAX_COUNT).map((issue) => ({
    path: issue.path.slice(0, VALIDATION_ISSUE_TEXT_MAX_LENGTH),
    message: issue.message.slice(0, VALIDATION_ISSUE_TEXT_MAX_LENGTH)
  }));
}

function normalizeServiceInput(
  input: ValidateAndSaveAiQualificationOutputInput
): Required<Omit<
  ValidateAndSaveAiQualificationOutputInput,
  "actorLabel" | "expectedCurrentResultId" | "auditReadiness" | "auditGuidance"
>> & {
  actorLabel: string | null;
  expectedCurrentResultId: string | null;
  auditReadiness: AiQualificationAuditReadiness | null;
  auditGuidance: AiQualificationAuditGuidance | null;
} {
  return {
    inquiryId: input.inquiryId,
    candidateOutput: input.candidateOutput,
    candidateSource: aiQualificationCandidateSourceSchema.parse(
      input.candidateSource ?? "demo_api"
    ),
    actorType: input.actorType ?? "system",
    actorId: input.actorId ?? "ai-enrichment",
    actorLabel: input.actorLabel ?? null,
    suppressStatusMutation: input.suppressStatusMutation ?? false,
    expectedCurrentResultId: input.expectedCurrentResultId ?? null,
    auditReadiness: input.auditReadiness ?? null,
    auditGuidance: input.auditGuidance ?? null
  };
}

function buildPersistInput(
  id: string,
  inquiry: InquiryRecord,
  input: ReturnType<typeof normalizeServiceInput>,
  validation: AiQualificationValidationResult
): PersistAiQualificationResultInput {
  const output = validation.output;
  const acceptedOutput = validation.validationStatus === "accepted" ? output : null;

  return {
    id,
    inquiryId: inquiry.id,
    businessConfigVersionId: inquiry.businessConfigVersionId,
    businessConfigKey: inquiry.businessConfigKey,
    businessConfigVersion: inquiry.businessConfigVersion,
    contractVersion: output?.contractVersion ?? AI_QUALIFICATION_CONTRACT_VERSION,
    validationStatus: validation.validationStatus,
    primaryCategoryKey: acceptedOutput?.primaryCategoryKey ?? null,
    secondaryTagKeys: acceptedOutput?.secondaryTagKeys ?? [],
    extractedFields: acceptedOutput?.extractedFields ?? [],
    missingFieldKeys: acceptedOutput?.missingFieldKeys ?? [],
    confidence: acceptedOutput?.confidence ?? null,
    confidenceRationale: acceptedOutput?.confidenceRationale ?? null,
    riskFlags: acceptedOutput?.riskFlags ?? [],
    suggestedRoute: acceptedOutput?.suggestedRoute ?? null,
    aiHumanReviewRequired: acceptedOutput?.humanReviewRequired ?? null,
    enforcedHumanReviewRequired: validation.enforcedHumanReviewRequired,
    suggestedNextStep: acceptedOutput?.suggestedNextStep ?? null,
    failureReason:
      validation.validationStatus === "rejected" ? validation.failureReason : null,
    validationIssues:
      validation.validationStatus === "rejected" ? validation.issues : [],
    reviewReasonKeys:
      validation.validationStatus === "accepted"
        ? validation.reviewReasonKeys
        : ["validation_rejected"],
    candidateSource: input.candidateSource,
    actorType: input.actorType,
    actorId: input.actorId,
    actorLabel: input.actorLabel
  };
}

function selectStaffReviewStatus(
  currentStatus: InquiryStatus,
  reviewRequired: boolean
): InquiryStatus | undefined {
  if (!reviewRequired) {
    return undefined;
  }

  if (currentStatus === "Escalated" || currentStatus === "Closed") {
    return currentStatus;
  }

  return "Ready for Review";
}

function buildAiQualificationEvents(
  inquiry: InquiryRecord,
  input: ReturnType<typeof normalizeServiceInput>,
  persistInput: PersistAiQualificationResultInput,
  validation: AiQualificationValidationResult,
  selectedStatus: InquiryStatus | undefined
): CreateInquiryEventRepositoryInput[] {
  const now = new Date();
  const nextTimestamp = createEventTimestampFactory(now);
  const createdAt = now.toISOString();
  const eventSource = eventSourceForCandidateSource(input.candidateSource);
  const base = {
    inquiryId: inquiry.id,
    source: eventSource,
    actorType: input.actorType,
    actorId: input.actorId,
    businessConfigVersionId: inquiry.businessConfigVersionId,
    businessConfigKey: inquiry.businessConfigKey,
    businessConfigVersion: inquiry.businessConfigVersion
  } satisfies Omit<CreateInquiryEventRepositoryInput, "eventType" | "metadata" | "occurredAt">;
  const metadataBase = compactUndefinedValues({
    inquiryId: inquiry.id,
    source: input.candidateSource,
    actorType: input.actorType,
    actorId: input.actorId,
    actorLabel: input.actorLabel ?? undefined,
    businessConfigVersionId: inquiry.businessConfigVersionId,
    businessConfigKey: inquiry.businessConfigKey,
    businessConfigVersion: inquiry.businessConfigVersion,
    contractVersion: persistInput.contractVersion,
    createdAt
  });
  const output = validation.output;
  const eventOccurredAt = nextTimestamp();
  const eventMetadataBase = {
    ...metadataBase,
    occurredAt: eventOccurredAt.toISOString()
  };
  const guidanceMetadata = input.auditGuidance
    ? compactUndefinedValues({
        sourceAiResultId: input.auditGuidance.sourceAiResultId,
        guidanceResultId: persistInput.id,
        suggestedNextStepKind: input.auditGuidance.guidanceKind ?? undefined,
        appliedGuidanceKeys: input.auditGuidance.appliedGuidanceKeys,
        missingFieldKeys: input.auditGuidance.missingFieldKeys,
        missingFieldLabels: input.auditGuidance.missingFieldLabels,
        safetyDisposition: input.auditGuidance.safetyDisposition,
        unsafeCommitmentCategoriesAvoided:
          input.auditGuidance.unsafeCommitmentCategoriesAvoided,
        outcome: validation.validationStatus === "accepted" ? "accepted" : "rejected",
        staleCurrentDecision: input.auditGuidance.staleCurrentDecision
      })
    : {};
  const readiness =
    validation.validationStatus === "accepted" && output
      ? input.auditReadiness ??
        computeAuditReadiness(output, persistInput.enforcedHumanReviewRequired)
      : null;
  const events: CreateInquiryEventRepositoryInput[] = [
    validation.validationStatus === "accepted" && output
      ? {
          ...base,
          eventType: "ai_qualification_validated",
          metadata: {
            ...eventMetadataBase,
            ...guidanceMetadata,
            aiQualificationResultId: persistInput.id,
            primaryCategoryKey: output.primaryCategoryKey,
            secondaryTagKeys: output.secondaryTagKeys,
            confidence: output.confidence,
            missingFieldKeys: output.missingFieldKeys,
            isComplete: readiness?.isComplete ?? false,
            followUpReady: readiness?.followUpReady ?? false,
            commitmentReady: readiness?.commitmentReady ?? false,
            riskFlagKeys: output.riskFlags.map((riskFlag) => riskFlag.riskKey),
            suggestedRouteTargetKey: output.suggestedRoute.routeTargetKey,
            aiHumanReviewRequired: output.humanReviewRequired,
            enforcedHumanReviewRequired: persistInput.enforcedHumanReviewRequired,
            rationaleSummary: output.confidenceRationale
          },
          occurredAt: eventOccurredAt,
          createdAt: now
        }
      : {
          ...base,
          eventType: "ai_qualification_rejected",
          metadata: {
            ...eventMetadataBase,
            ...guidanceMetadata,
            aiQualificationResultId: persistInput.id,
            validationStatus: "rejected",
            failureReason:
              validation.validationStatus === "rejected"
                ? validation.failureReason
                : "schema_validation_failed",
            issueSummaries:
              validation.validationStatus === "rejected"
                ? validation.issues
                : [{ path: "$", message: "Rejected AI qualification output." }],
            staffReviewStatusSelected: selectedStatus ?? inquiry.status
          },
          occurredAt: eventOccurredAt,
          createdAt: now
        }
  ];

  if (selectedStatus && selectedStatus !== inquiry.status) {
    const statusOccurredAt = nextTimestamp();

    events.push({
      ...base,
      eventType: "status_changed",
      metadata: {
        businessConfigVersionId: inquiry.businessConfigVersionId,
        businessConfigKey: inquiry.businessConfigKey,
        businessConfigVersion: inquiry.businessConfigVersion,
        actorType: input.actorType,
        actorId: input.actorId,
        actorLabel: input.actorLabel ?? undefined,
        occurredAt: statusOccurredAt.toISOString(),
        fromStatus: inquiry.status,
        toStatus: selectedStatus,
        reason:
          validation.validationStatus === "rejected"
            ? `ai_qualification_rejected:${validation.failureReason}`
            : "ai_qualification_review_required",
        accepted: true
      },
      occurredAt: statusOccurredAt,
      createdAt: now
    });
  }

  return events;
}

function computeAuditReadiness(
  output: AiQualificationOutput,
  enforcedHumanReviewRequired: boolean
) {
  const coveredFieldKeys = new Set(
    output.extractedFields
      .filter((field) => {
        if (field.valueMode === "provided") {
          return hasProvidedFieldValue(field.value);
        }

        return field.valueMode === "not_applicable" && hasRequiredText(field.rationale);
      })
      .map((field) => field.fieldKey)
  );
  const isComplete = output.missingFieldKeys.length === 0;
  const hasContactContext =
    coveredFieldKeys.has("contact_details") ||
    coveredFieldKeys.has("preferred_follow_up_channel");
  const hasRequestContext = [
    "needs_or_issue_description",
    "request_type",
    "equipment_or_area",
    "current_stage"
  ].some((fieldKey) => coveredFieldKeys.has(fieldKey));

  return {
    isComplete,
    followUpReady: hasContactContext && hasRequestContext,
    commitmentReady:
      isComplete && !enforcedHumanReviewRequired && output.riskFlags.length === 0
  };
}

function createAiQualificationResultId() {
  aiResultIdCounter = (aiResultIdCounter + 1) % AI_RESULT_ID_COUNTER_MAX;

  return [
    "ai-qualification",
    Date.now().toString(36),
    aiResultIdCounter.toString(36).padStart(4, "0"),
    randomUUID()
  ].join("-");
}

function eventSourceForCandidateSource(candidateSource: AiQualificationCandidateSource) {
  if (candidateSource === "test_fixture") {
    return "simulated_sample" as const;
  }

  return "manual_entry" as const;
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

function resolveDependencies(dependencies: AiQualificationServiceDependencies) {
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
        getAiQualificationRepository()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new AiQualificationConflictError(error.message);
    }

    throw error;
  }
}
