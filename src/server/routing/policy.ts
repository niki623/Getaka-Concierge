import { getAiQualificationRepository, resetFallbackAiQualificationRepositoryForTests } from "../ai-enrichment/repository";
import type { AiQualificationResultRecord } from "../ai-enrichment/schema";
import type { AiQualificationRepository } from "../ai-enrichment/types";
import { getConfigurationRepository } from "../configuration/repository";
import type { BusinessConfiguration } from "../configuration/schema";
import { ConfigurationValidationError, type ConfigurationRepository } from "../configuration/types";
import { getInquiryRepository, resetFallbackInquiryRepositoryForTests } from "../inquiries/repository";
import type { InquiryRecord, InquiryRepository, InquiryStatus } from "../inquiries/types";
import {
  getQualificationRepository,
  resetFallbackQualificationRepositoryForTests
} from "../qualification/repository";
import type {
  PersistQualificationInput,
  QualificationRepository,
  SavedQualificationSnapshot
} from "../qualification/types";
import { QualificationRepositoryConflictError } from "../qualification/types";
import {
  getInquiryEventRepository,
  resetFallbackInquiryEventRepositoryForTests
} from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRepository
} from "../status-audit/types";

const FIELD_VALUE_MAX_LENGTH = 500;
const POLICY_ACTOR_ID = "routing-policy-service";
const POLICY_ACTOR_LABEL = "Deterministic routing policy";

export const routingPolicyReasonKeys = [
  "manual_route_protected",
  "no_current_ai_result",
  "unsupported_category",
  "blocking_risk",
  "conflicting_fields",
  "missing_required_fields",
  "low_confidence",
  "route_target_missing",
  "configuration_error",
  "closed_inquiry",
  "escalated_inquiry_locked"
] as const;

export type RoutingPolicyReasonKey = (typeof routingPolicyReasonKeys)[number];

export type RoutingPolicyDecision = "routed" | "held" | "no_change";

export type RoutingPolicyOutcome =
  | "auto_routed"
  | "held_for_review"
  | "already_decided"
  | "manual_route_protected"
  | "no_current_ai_result"
  | "routing_input_required";

export type RoutingPolicyFieldOutcome = "complete" | "missing" | "not_evaluated";
export type RoutingPolicyRiskOutcome = "clear" | "blocked" | "not_evaluated";

export type ApplyDeterministicRoutingPolicyOptions = {
  actorType?: CreateInquiryEventRepositoryInput["actorType"];
  actorId?: string | null;
  actorLabel?: string | null;
};

export type RoutingPolicyDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
  aiQualificationRepository?: AiQualificationRepository;
  qualificationRepository?: QualificationRepository;
};

export type RoutingPolicyResult = {
  inquiry: InquiryRecord;
  qualification: SavedQualificationSnapshot["qualification"] | null;
  routeResult: SavedQualificationSnapshot["routeResult"] | null;
  sourceAiResultId: string | null;
  decision: RoutingPolicyDecision;
  outcome: RoutingPolicyOutcome;
  routeTargetKey: string | null;
  holdReasonKey: string | null;
  primaryReasonKey: RoutingPolicyReasonKey | null;
  secondaryReasonKeys: RoutingPolicyReasonKey[];
  assignmentMode: "rule_based" | null;
  aiConfidence: number | null;
  policyConfidence: number | null;
  autoRouteMinConfidence: number;
  requiredFieldOutcome: RoutingPolicyFieldOutcome;
  blockingRiskOutcome: RoutingPolicyRiskOutcome;
  reason: string;
  blockingReasons: string[];
  missingFieldKeys: string[];
  riskFlagKeys: string[];
  reviewReasonKeys: string[];
  aiSuggestedRouteTargetKey: string | null;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  previousStatus: InquiryRecord["status"];
  currentStatus: InquiryRecord["status"];
  canonicalStateChanged: boolean;
};

type PolicyEvaluation = {
  decision: "routed" | "held";
  routeTargetKey: string | null;
  holdReasonKey: string | null;
  primaryReasonKey: RoutingPolicyReasonKey | null;
  secondaryReasonKeys: RoutingPolicyReasonKey[];
  status: InquiryStatus;
  reason: string;
  requiredFieldOutcome: RoutingPolicyFieldOutcome;
  blockingRiskOutcome: RoutingPolicyRiskOutcome;
  blockingReasons: string[];
  missingFieldKeys: string[];
  riskFlagKeys: string[];
  reviewReasonKeys: string[];
  fields: PersistQualificationInput["qualification"]["fields"];
};

type ActiveReasonInput = {
  hasBlockingRisk: boolean;
  hasConflictingFields: boolean;
  hasMissingRequiredFields: boolean;
  hasLowConfidence: boolean;
  hasRouteTargetMissing: boolean;
  hasConfigurationError: boolean;
};

let testDependencies: RoutingPolicyDependencies | null = null;

export class RoutingPolicyNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoutingPolicyNotFoundError";
  }
}

export class RoutingPolicyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoutingPolicyConflictError";
  }
}

export class RoutingPolicyInputRequiredError extends Error {
  readonly reason: "no_current_ai_result" | "routing_input_required";
  readonly result: RoutingPolicyResult;

  constructor(result: RoutingPolicyResult) {
    super(result.reason);
    this.name = "RoutingPolicyInputRequiredError";
    this.result = result;
    this.reason =
      result.outcome === "no_current_ai_result" ? "no_current_ai_result" : "routing_input_required";
  }
}

export async function applyDeterministicRoutingPolicyForInquiry(
  inquiryId: string,
  options: ApplyDeterministicRoutingPolicyOptions = {},
  dependencies: RoutingPolicyDependencies = {}
): Promise<RoutingPolicyResult> {
  const resolved = resolveDependencies(dependencies);
  const inquiry = await resolved.inquiryRepository.findById(inquiryId);

  if (!inquiry) {
    throw new RoutingPolicyNotFoundError(`Inquiry not found: ${inquiryId}.`);
  }

  const storedConfig = await resolved.configRepository.getVersion(
    inquiry.businessConfigKey,
    inquiry.businessConfigVersion
  );

  if (!storedConfig || storedConfig.id !== inquiry.businessConfigVersionId) {
    throw new RoutingPolicyConflictError(
      `Inquiry configuration snapshot could not be loaded: ${inquiry.businessConfigKey}@${inquiry.businessConfigVersion}.`
    );
  }

  const [previousSnapshot, currentAiResult] = await Promise.all([
    resolved.qualificationRepository.findByInquiryId(inquiry.id),
    resolved.aiQualificationRepository.findCurrentByInquiryId(inquiry.id)
  ]);
  const protectedResult = maybeBuildProtectedResult(
    inquiry,
    storedConfig.id,
    storedConfig.config,
    previousSnapshot,
    currentAiResult
  );

  if (protectedResult) {
    return protectedResult;
  }

  const eligibleResult = requireEligibleCurrentResult(
    inquiry,
    storedConfig.id,
    storedConfig.config,
    currentAiResult
  );
  const evaluation = evaluatePolicy(inquiry, storedConfig.config, eligibleResult, previousSnapshot);

  if (evaluation.primaryReasonKey === "unsupported_category") {
    throw new RoutingPolicyInputRequiredError(
      buildNoWriteResult({
        inquiry,
        config: storedConfig.config,
        businessConfigVersionId: storedConfig.id,
        currentAiResult: eligibleResult,
        previousSnapshot,
        primaryReasonKey: "unsupported_category",
        outcome: "routing_input_required",
        requiredFieldOutcome: evaluation.requiredFieldOutcome,
        blockingRiskOutcome: evaluation.blockingRiskOutcome,
        reason: "routing_policy:unsupported_category"
      })
    );
  }

  if (inquiry.status === "Closed") {
    throw new RoutingPolicyInputRequiredError(
      buildNoWriteResult({
        inquiry,
        config: storedConfig.config,
        businessConfigVersionId: storedConfig.id,
        currentAiResult: eligibleResult,
        previousSnapshot,
        primaryReasonKey: "closed_inquiry",
        outcome: "routing_input_required",
        requiredFieldOutcome: evaluation.requiredFieldOutcome,
        blockingRiskOutcome: evaluation.blockingRiskOutcome,
        reason: "routing_policy:closed_inquiry"
      })
    );
  }

  if (inquiry.status === "Escalated" && evaluation.decision === "routed") {
    throw new RoutingPolicyInputRequiredError(
      buildNoWriteResult({
        inquiry,
        config: storedConfig.config,
        businessConfigVersionId: storedConfig.id,
        currentAiResult: eligibleResult,
        previousSnapshot,
        primaryReasonKey: "escalated_inquiry_locked",
        outcome: "routing_input_required",
        requiredFieldOutcome: evaluation.requiredFieldOutcome,
        blockingRiskOutcome: evaluation.blockingRiskOutcome,
        reason: "routing_policy:escalated_inquiry_locked"
      })
    );
  }

  const idempotentResult = await maybeBuildIdempotentResult(
    resolved.eventRepository,
    inquiry,
    storedConfig.id,
    storedConfig.config,
    previousSnapshot,
    eligibleResult,
    evaluation
  );

  if (idempotentResult) {
    return idempotentResult;
  }

  await requireCurrentAiResultUnchanged(
    resolved.aiQualificationRepository,
    inquiry.id,
    eligibleResult.id
  );

  const persistInput = buildPersistInput(
    inquiry,
    storedConfig.id,
    storedConfig.config,
    eligibleResult,
    evaluation,
    options
  );
  const events = buildPolicyEvents(
    inquiry,
    storedConfig.id,
    storedConfig.config,
    previousSnapshot,
    eligibleResult,
    evaluation,
    options
  );
  const saved = await savePolicySnapshot(
    resolved.qualificationRepository,
    persistInput,
    {
      inquiryRepository: resolved.inquiryRepository,
      eventRepository: resolved.eventRepository,
      status: evaluation.status,
      events,
      expectedInquiryStatus: inquiry.status,
      expectedQualificationUpdatedAt: previousSnapshot?.qualification.updatedAt.toISOString(),
      expectedCurrentRouteResultId: previousSnapshot?.routeResult.id ?? null
    }
  ).catch(async (error: unknown) => {
    if (!(error instanceof RoutingPolicyConflictError)) {
      throw error;
    }

    const [latestInquiry, latestSnapshot] = await Promise.all([
      resolved.inquiryRepository.findById(inquiry.id),
      resolved.qualificationRepository.findByInquiryId(inquiry.id)
    ]);

    if (!latestInquiry) {
      throw new RoutingPolicyConflictError("Inquiry disappeared after routing policy conflict.");
    }

    const latestProtected = maybeBuildProtectedResult(
      latestInquiry,
      storedConfig.id,
      storedConfig.config,
      latestSnapshot,
      eligibleResult
    );

    if (latestProtected) {
      return latestProtected;
    }

    const latestIdempotent = await maybeBuildIdempotentResult(
      resolved.eventRepository,
      latestInquiry,
      storedConfig.id,
      storedConfig.config,
      latestSnapshot,
      eligibleResult,
      evaluation,
      { requirePolicyEvent: false }
    );

    if (latestIdempotent) {
      return latestIdempotent;
    }

    throw error;
  });

  if ("canonicalStateChanged" in saved) {
    return saved;
  }
  const updatedInquiry = await resolved.inquiryRepository.findById(inquiry.id);

  if (!updatedInquiry) {
    throw new RoutingPolicyConflictError("Inquiry disappeared after routing policy save.");
  }

  return buildWrittenResult({
    inquiry,
    updatedInquiry,
    config: storedConfig.config,
    businessConfigVersionId: storedConfig.id,
    currentAiResult: eligibleResult,
    saved,
    evaluation
  });
}

export function setRoutingPolicyServiceDependenciesForTests(
  dependencies: RoutingPolicyDependencies
) {
  testDependencies = dependencies;
}

export function resetRoutingPolicyServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
  resetFallbackAiQualificationRepositoryForTests();
  resetFallbackQualificationRepositoryForTests();
}

function maybeBuildProtectedResult(
  inquiry: InquiryRecord,
  businessConfigVersionId: string,
  config: BusinessConfiguration,
  previousSnapshot: SavedQualificationSnapshot | null,
  currentAiResult: AiQualificationResultRecord | null
) {
  if (
    previousSnapshot?.routeResult.assignmentMode !== "manual" &&
    previousSnapshot?.routeResult.assignmentMode !== "staff_confirmed"
  ) {
    return null;
  }

  return {
    inquiry,
    qualification: previousSnapshot.qualification,
    routeResult: previousSnapshot.routeResult,
    sourceAiResultId: currentAiResult?.id ?? null,
    decision: "no_change",
    outcome: "manual_route_protected",
    routeTargetKey: previousSnapshot.routeResult.routeTargetKey,
    holdReasonKey: previousSnapshot.routeResult.holdReasonKey,
    primaryReasonKey: "manual_route_protected",
    secondaryReasonKeys: [],
    assignmentMode: null,
    aiConfidence: currentAiResult?.confidence ?? null,
    policyConfidence: currentAiResult?.confidence ?? null,
    autoRouteMinConfidence: config.confidencePolicy.autoRouteMinConfidence,
    requiredFieldOutcome: "not_evaluated",
    blockingRiskOutcome: "not_evaluated",
    reason: "routing_policy:manual_route_protected",
    blockingReasons: [],
    missingFieldKeys: previousSnapshot.qualification.missingFieldKeys,
    riskFlagKeys: currentAiResult?.riskFlags.map((riskFlag) => riskFlag.riskKey).sort() ?? [],
    reviewReasonKeys: currentAiResult ? stableUnique(currentAiResult.reviewReasonKeys) : [],
    aiSuggestedRouteTargetKey: currentAiResult?.suggestedRoute?.routeTargetKey ?? null,
    businessConfigVersionId,
    businessConfigKey: config.businessConfigKey,
    businessConfigVersion: config.businessConfigVersion,
    previousStatus: inquiry.status,
    currentStatus: inquiry.status,
    canonicalStateChanged: false
  } satisfies RoutingPolicyResult;
}

async function requireCurrentAiResultUnchanged(
  aiQualificationRepository: AiQualificationRepository,
  inquiryId: string,
  expectedResultId: string
) {
  const currentResult = await aiQualificationRepository.findCurrentByInquiryId(inquiryId);

  if (currentResult?.id !== expectedResultId) {
    throw new RoutingPolicyConflictError(
      "routing_policy: current AI result changed before routing policy could be saved."
    );
  }
}

function requireEligibleCurrentResult(
  inquiry: InquiryRecord,
  businessConfigVersionId: string,
  config: BusinessConfiguration,
  currentAiResult: AiQualificationResultRecord | null
) {
  if (!currentAiResult) {
    throw new RoutingPolicyInputRequiredError(
      buildNoWriteResult({
        inquiry,
        config,
        businessConfigVersionId,
        currentAiResult,
        previousSnapshot: null,
        primaryReasonKey: "no_current_ai_result",
        outcome: "no_current_ai_result",
        requiredFieldOutcome: "not_evaluated",
        blockingRiskOutcome: "not_evaluated",
        reason: "routing_policy:no_current_ai_result"
      })
    );
  }

  const configMatches =
    currentAiResult.businessConfigVersionId === inquiry.businessConfigVersionId &&
    currentAiResult.businessConfigKey === inquiry.businessConfigKey &&
    currentAiResult.businessConfigVersion === inquiry.businessConfigVersion;

  if (
    currentAiResult.validationStatus !== "accepted" ||
    !configMatches ||
    !currentAiResult.primaryCategoryKey ||
    currentAiResult.confidence === null ||
    !currentAiResult.suggestedRoute
  ) {
    throw new RoutingPolicyInputRequiredError(
      buildNoWriteResult({
        inquiry,
        config,
        businessConfigVersionId,
        currentAiResult,
        previousSnapshot: null,
        primaryReasonKey: configMatches ? "no_current_ai_result" : "configuration_error",
        outcome: "routing_input_required",
        requiredFieldOutcome: "not_evaluated",
        blockingRiskOutcome: "not_evaluated",
        reason: "routing_policy:routing_input_required"
      })
    );
  }

  const requiredFieldKeys = requiredFieldsForCategory(currentAiResult.primaryCategoryKey, config);
  const lacksExtractionOutput =
    requiredFieldKeys.length > 0 && currentAiResult.extractedFields.length === 0;
  const coveredInputKeys = new Set([
    ...currentAiResult.extractedFields.map((field) => field.fieldKey),
    ...currentAiResult.missingFieldKeys
  ]);
  const lacksExtractionCoverage =
    requiredFieldKeys.length > 0 &&
    requiredFieldKeys.some((fieldKey) => !coveredInputKeys.has(fieldKey));

  if (lacksExtractionOutput || lacksExtractionCoverage) {
    throw new RoutingPolicyInputRequiredError(
      buildNoWriteResult({
        inquiry,
        config,
        businessConfigVersionId,
        currentAiResult,
        previousSnapshot: null,
        primaryReasonKey: "no_current_ai_result",
        outcome: "routing_input_required",
        requiredFieldOutcome: "not_evaluated",
        blockingRiskOutcome: "not_evaluated",
        reason: "routing_policy:routing_input_required"
      })
    );
  }

  return currentAiResult;
}

function evaluatePolicy(
  inquiry: InquiryRecord,
  config: BusinessConfiguration,
  aiResult: AiQualificationResultRecord,
  previousSnapshot: SavedQualificationSnapshot | null
): PolicyEvaluation {
  const references = buildConfigReferences(config);
  const primaryCategoryKey = aiResult.primaryCategoryKey;

  if (!primaryCategoryKey || !references.categoryKeys.has(primaryCategoryKey)) {
    return noWriteLikeHeldEvaluation("unsupported_category", aiResult, config);
  }

  const requiredFieldKeys = requiredFieldsForCategory(primaryCategoryKey, config);
  const fieldCoverage = computeFieldCoverage(requiredFieldKeys, aiResult, config);
  const routeRule = config.routingRules.find((rule) => rule.categoryKey === primaryCategoryKey);
  const configuredRouteTargetKey = routeRule?.routeTargetKey ?? null;
  const configuredRouteTargetExists = configuredRouteTargetKey
    ? references.routeTargetKeys.has(configuredRouteTargetKey)
    : false;
  const suggestedRouteTargetKey = aiResult.suggestedRoute?.routeTargetKey ?? null;
  const routeSuggestionMismatch =
    Boolean(suggestedRouteTargetKey && configuredRouteTargetKey) &&
    suggestedRouteTargetKey !== configuredRouteTargetKey;
  const riskFlagKeys = stableUnique(aiResult.riskFlags.map((riskFlag) => riskFlag.riskKey));
  const reviewReasonKeys = stableUnique([
    ...aiResult.reviewReasonKeys,
    ...reviewReasonsRequiredByFlags(aiResult)
  ]);
  const blockingReasons = stableUnique([
    ...riskFlagKeys,
    ...reviewReasonKeys.filter(isBlockingReviewReason)
  ]);
  const hasBlockingRisk = blockingReasons.length > 0;
  const hasConflictingFields =
    fieldCoverage.conflictingFieldKeys.length > 0 || hasStaffFieldConflicts(previousSnapshot, aiResult);
  const confidence = aiResult.confidence ?? 0;
  const hasLowConfidence = confidence < config.confidencePolicy.autoRouteMinConfidence;
  const hasRouteTargetMissing = !configuredRouteTargetKey || !configuredRouteTargetExists;
  const hasConfigurationError = routeSuggestionMismatch;
  const activeReasons = activePolicyReasons({
    hasBlockingRisk,
    hasConflictingFields,
    hasMissingRequiredFields: fieldCoverage.missingFieldKeys.length > 0,
    hasLowConfidence,
    hasRouteTargetMissing,
    hasConfigurationError
  });
  const primaryReasonKey = activeReasons[0];
  const secondaryReasonKeys = activeReasons.slice(1);

  if (primaryReasonKey === "blocking_risk") {
    const holdReasonKey = selectBlockingHoldReason(aiResult, config, reviewReasonKeys);
    return heldEvaluation({
      primaryReasonKey,
      holdReasonKey,
      status: statusForHold(holdReasonKey, aiResult.confidence ?? null, config),
      aiResult,
      config,
      fieldCoverage,
      routeTargetKey: null,
      blockingRiskOutcome: "blocked",
      blockingReasons,
      riskFlagKeys,
      reviewReasonKeys,
      secondaryReasonKeys
    });
  }

  if (primaryReasonKey === "conflicting_fields") {
    return heldEvaluation({
      primaryReasonKey,
      holdReasonKey: holdReasonOrFallback(config, "configuration_error"),
      status: "Ready for Review",
      aiResult,
      config,
      fieldCoverage,
      routeTargetKey: null,
      blockingRiskOutcome: hasBlockingRisk ? "blocked" : "clear",
      blockingReasons,
      riskFlagKeys,
      reviewReasonKeys,
      secondaryReasonKeys
    });
  }

  if (primaryReasonKey === "missing_required_fields") {
    return heldEvaluation({
      primaryReasonKey,
      holdReasonKey: holdReasonOrFallback(config, "missing_required_fields"),
      status: "Needs Info",
      aiResult,
      config,
      fieldCoverage,
      routeTargetKey: null,
      blockingRiskOutcome: "clear",
      blockingReasons,
      riskFlagKeys,
      reviewReasonKeys,
      secondaryReasonKeys
    });
  }

  if (primaryReasonKey === "low_confidence") {
    return heldEvaluation({
      primaryReasonKey,
      holdReasonKey: holdReasonOrFallback(config, "low_confidence"),
      status:
        confidence < config.confidencePolicy.humanEscalationBelowConfidence
          ? "Escalated"
          : "Ready for Review",
      aiResult,
      config,
      fieldCoverage,
      routeTargetKey: null,
      blockingRiskOutcome: "clear",
      blockingReasons,
      riskFlagKeys,
      reviewReasonKeys,
      secondaryReasonKeys
    });
  }

  if (primaryReasonKey === "route_target_missing") {
    return heldEvaluation({
      primaryReasonKey,
      holdReasonKey: holdReasonOrFallback(config, "route_target_missing"),
      status: "Ready for Review",
      aiResult,
      config,
      fieldCoverage,
      routeTargetKey: null,
      blockingRiskOutcome: "clear",
      blockingReasons,
      riskFlagKeys,
      reviewReasonKeys,
      secondaryReasonKeys
    });
  }

  if (primaryReasonKey === "configuration_error") {
    return heldEvaluation({
      primaryReasonKey,
      holdReasonKey: holdReasonOrFallback(config, "configuration_error"),
      status: "Ready for Review",
      aiResult,
      config,
      fieldCoverage,
      routeTargetKey: null,
      blockingRiskOutcome: "clear",
      blockingReasons,
      riskFlagKeys,
      reviewReasonKeys,
      secondaryReasonKeys
    });
  }

  return {
    decision: "routed",
    routeTargetKey: configuredRouteTargetKey,
    holdReasonKey: null,
    primaryReasonKey: null,
    secondaryReasonKeys,
    status: "Assigned",
    reason: "routing_policy:auto_routed",
    requiredFieldOutcome: "complete",
    blockingRiskOutcome: "clear",
    blockingReasons,
    missingFieldKeys: [],
    riskFlagKeys,
    reviewReasonKeys,
    fields: fieldCoverage.fields
  };
}

function heldEvaluation(input: {
  primaryReasonKey: RoutingPolicyReasonKey;
  holdReasonKey: string;
  status: InquiryStatus;
  aiResult: AiQualificationResultRecord;
  config: BusinessConfiguration;
  fieldCoverage: FieldCoverageResult;
  routeTargetKey: string | null;
  blockingRiskOutcome: RoutingPolicyRiskOutcome;
  blockingReasons: string[];
  riskFlagKeys: string[];
  reviewReasonKeys: string[];
  secondaryReasonKeys: RoutingPolicyReasonKey[];
}): PolicyEvaluation {
  return {
    decision: "held",
    routeTargetKey: input.routeTargetKey,
    holdReasonKey: input.holdReasonKey,
    primaryReasonKey: input.primaryReasonKey,
    secondaryReasonKeys: input.secondaryReasonKeys,
    status: input.status,
    reason: `routing_policy:${input.primaryReasonKey}`,
    requiredFieldOutcome:
      input.fieldCoverage.missingFieldKeys.length > 0 ? "missing" : "complete",
    blockingRiskOutcome: input.blockingRiskOutcome,
    blockingReasons: input.blockingReasons,
    missingFieldKeys: input.fieldCoverage.missingFieldKeys,
    riskFlagKeys: input.riskFlagKeys,
    reviewReasonKeys: input.reviewReasonKeys,
    fields: input.fieldCoverage.fields
  };
}

function activePolicyReasons(input: ActiveReasonInput): RoutingPolicyReasonKey[] {
  const reasons: RoutingPolicyReasonKey[] = [];

  if (input.hasBlockingRisk) {
    reasons.push("blocking_risk");
  }

  if (input.hasConflictingFields) {
    reasons.push("conflicting_fields");
  }

  if (input.hasMissingRequiredFields) {
    reasons.push("missing_required_fields");
  }

  if (input.hasLowConfidence) {
    reasons.push("low_confidence");
  }

  if (input.hasRouteTargetMissing) {
    reasons.push("route_target_missing");
  }

  if (input.hasConfigurationError) {
    reasons.push("configuration_error");
  }

  return reasons;
}

function noWriteLikeHeldEvaluation(
  primaryReasonKey: RoutingPolicyReasonKey,
  aiResult: AiQualificationResultRecord,
  config: BusinessConfiguration
): PolicyEvaluation {
  return {
    decision: "held",
    routeTargetKey: null,
    holdReasonKey: holdReasonOrFallback(config, "configuration_error"),
    primaryReasonKey,
    secondaryReasonKeys: [],
    status: "Ready for Review",
    reason: `routing_policy:${primaryReasonKey}`,
    requiredFieldOutcome: "not_evaluated",
    blockingRiskOutcome: "not_evaluated",
    blockingReasons: [],
    missingFieldKeys: stableUnique(aiResult.missingFieldKeys),
    riskFlagKeys: aiResult.riskFlags.map((riskFlag) => riskFlag.riskKey).sort(),
    reviewReasonKeys: stableUnique(aiResult.reviewReasonKeys),
    fields: []
  };
}

type FieldCoverageResult = {
  fields: PersistQualificationInput["qualification"]["fields"];
  missingFieldKeys: string[];
  conflictingFieldKeys: string[];
};

function computeFieldCoverage(
  requiredFieldKeys: string[],
  aiResult: AiQualificationResultRecord,
  config: BusinessConfiguration
): FieldCoverageResult {
  const requiredFieldKeySet = new Set(requiredFieldKeys);
  const explicitMissingKeys = new Set(aiResult.missingFieldKeys);
  const fieldByKey = new Map(aiResult.extractedFields.map((field) => [field.fieldKey, field]));
  const configuredFieldKeys = config.fieldDefinitions.map((field) => field.key);
  const fieldTypeByKey = new Map(config.fieldDefinitions.map((field) => [field.key, field.type] as const));
  const includedFieldKeys = configuredFieldKeys.filter(
    (fieldKey) =>
      fieldByKey.has(fieldKey) ||
      requiredFieldKeySet.has(fieldKey) ||
      explicitMissingKeys.has(fieldKey)
  );
  const fields: FieldCoverageResult["fields"] = [];
  const missingFieldKeys: string[] = [];
  const conflictingFieldKeys: string[] = [];

  for (const fieldKey of includedFieldKeys) {
    const field = fieldByKey.get(fieldKey);
    const isRequired = requiredFieldKeySet.has(fieldKey);
    const isExplicitlyMissing = explicitMissingKeys.has(fieldKey);
    const fieldType = fieldTypeByKey.get(fieldKey) ?? "text";
    const normalizedValue =
      field?.valueMode === "provided" ? normalizeFieldValue(field.value, fieldType) : null;
    const isProvided =
      Boolean(field) &&
      field?.valueMode === "provided" &&
      normalizedValue !== null &&
      field.confidence >= config.confidencePolicy.staffReviewBelowConfidence;
    const isNotApplicable =
      field?.valueMode === "not_applicable" && hasBoundedText(field.rationale);
    const isMissing = isRequired && !isProvided && !isNotApplicable;

    if (isExplicitlyMissing && (isProvided || isNotApplicable)) {
      conflictingFieldKeys.push(fieldKey);
    }

    if (isMissing) {
      missingFieldKeys.push(fieldKey);
    }

    fields.push({
      fieldKey,
      value: isProvided ? normalizedValue : null,
      valueMode: isNotApplicable ? "not_applicable" : isProvided ? "provided" : "missing",
      isRequired,
      isMissing,
      note: isNotApplicable ? field?.rationale ?? null : null
    });
  }

  return {
    fields,
    missingFieldKeys: stableUnique(missingFieldKeys),
    conflictingFieldKeys: stableUnique(conflictingFieldKeys)
  };
}

function hasStaffFieldConflicts(
  previousSnapshot: SavedQualificationSnapshot | null,
  aiResult: AiQualificationResultRecord
) {
  if (previousSnapshot?.routeResult.assignmentMode !== "staff_confirmed") {
    return false;
  }

  const aiValues = new Map(
    aiResult.extractedFields
      .filter((field) => field.valueMode === "provided" && field.value !== null)
      .map((field) => [field.fieldKey, String(field.value).trim()])
  );

  return previousSnapshot.qualification.fields.some((field) => {
    const aiValue = aiValues.get(field.fieldKey);
    return Boolean(aiValue && field.value && field.value !== aiValue);
  });
}

async function maybeBuildIdempotentResult(
  eventRepository: InquiryEventRepository,
  inquiry: InquiryRecord,
  businessConfigVersionId: string,
  config: BusinessConfiguration,
  previousSnapshot: SavedQualificationSnapshot | null,
  aiResult: AiQualificationResultRecord,
  evaluation: PolicyEvaluation,
  options: { requirePolicyEvent?: boolean } = {}
) {
  if (!previousSnapshot || previousSnapshot.routeResult.assignmentMode !== "rule_based") {
    return null;
  }

  if (
    previousSnapshot.routeResult.decision !== evaluation.decision ||
    previousSnapshot.routeResult.routeTargetKey !== evaluation.routeTargetKey ||
    previousSnapshot.routeResult.holdReasonKey !== evaluation.holdReasonKey ||
    previousSnapshot.routeResult.reason !== evaluation.reason ||
    previousSnapshot.qualification.primaryCategoryKey !== aiResult.primaryCategoryKey ||
    !sameStringArray(previousSnapshot.qualification.missingFieldKeys, evaluation.missingFieldKeys) ||
    inquiry.status !== evaluation.status
  ) {
    return null;
  }

  if (options.requirePolicyEvent !== false) {
    const events = await eventRepository.list({ inquiryId: inquiry.id, eventType: "route_decided" });
    const hasPolicyEvent = events.some(
      (event) =>
        event.metadata.sourceAiResultId === aiResult.id &&
        event.metadata.policyOutcome === (evaluation.decision === "routed" ? "auto_routed" : "held_for_review")
    );

    if (!hasPolicyEvent) {
      return null;
    }
  }

  return {
    inquiry,
    qualification: previousSnapshot.qualification,
    routeResult: previousSnapshot.routeResult,
    sourceAiResultId: aiResult.id,
    decision: "no_change",
    outcome: "already_decided",
    routeTargetKey: previousSnapshot.routeResult.routeTargetKey,
    holdReasonKey: previousSnapshot.routeResult.holdReasonKey,
    primaryReasonKey: evaluation.primaryReasonKey,
    secondaryReasonKeys: evaluation.secondaryReasonKeys,
    assignmentMode: "rule_based",
    aiConfidence: aiResult.confidence,
    policyConfidence: aiResult.confidence,
    autoRouteMinConfidence: config.confidencePolicy.autoRouteMinConfidence,
    requiredFieldOutcome: evaluation.requiredFieldOutcome,
    blockingRiskOutcome: evaluation.blockingRiskOutcome,
    reason: "routing_policy:idempotent_no_change",
    blockingReasons: evaluation.blockingReasons,
    missingFieldKeys: evaluation.missingFieldKeys,
    riskFlagKeys: evaluation.riskFlagKeys,
    reviewReasonKeys: evaluation.reviewReasonKeys,
    aiSuggestedRouteTargetKey: aiResult.suggestedRoute?.routeTargetKey ?? null,
    businessConfigVersionId,
    businessConfigKey: config.businessConfigKey,
    businessConfigVersion: config.businessConfigVersion,
    previousStatus: inquiry.status,
    currentStatus: inquiry.status,
    canonicalStateChanged: false
  } satisfies RoutingPolicyResult;
}

function buildPersistInput(
  inquiry: InquiryRecord,
  businessConfigVersionId: string,
  config: BusinessConfiguration,
  aiResult: AiQualificationResultRecord,
  evaluation: PolicyEvaluation,
  options: ApplyDeterministicRoutingPolicyOptions
): PersistQualificationInput {
  const actor = normalizePolicyActor(options);

  return {
    inquiryId: inquiry.id,
    businessConfigVersionId,
    businessConfigKey: config.businessConfigKey,
    businessConfigVersion: config.businessConfigVersion,
    qualification: {
      primaryCategoryKey: aiResult.primaryCategoryKey ?? "human_escalation",
      secondaryTagKeys: aiResult.secondaryTagKeys,
      fields: evaluation.fields,
      missingFieldKeys: evaluation.missingFieldKeys,
      holdReasonKey: evaluation.holdReasonKey,
      suggestedNextAction: null,
      actorType: actor.actorType,
      actorId: actor.actorId,
      actorLabel: actor.actorLabel
    },
    routeResult: {
      decision: evaluation.decision,
      routeTargetKey: evaluation.routeTargetKey,
      ownerId: null,
      workflowKey: null,
      assignmentMode: "rule_based",
      holdReasonKey: evaluation.holdReasonKey,
      reason: evaluation.reason,
      actorType: actor.actorType,
      actorId: actor.actorId,
      actorLabel: actor.actorLabel
    }
  };
}

function buildPolicyEvents(
  inquiry: InquiryRecord,
  businessConfigVersionId: string,
  config: BusinessConfiguration,
  previousSnapshot: SavedQualificationSnapshot | null,
  aiResult: AiQualificationResultRecord,
  evaluation: PolicyEvaluation,
  options: ApplyDeterministicRoutingPolicyOptions
): CreateInquiryEventRepositoryInput[] {
  const actor = normalizePolicyActor(options);
  const now = new Date();
  const nextTimestamp = createEventTimestampFactory(now);
  const outcome = evaluation.decision === "routed" ? "auto_routed" : "held_for_review";
  const policyEventKey =
    evaluation.decision === "routed"
      ? "routing_policy_auto_routed"
      : "routing_policy_held_for_review";
  const base = {
    inquiryId: inquiry.id,
    source: "manual_entry" as const,
    actorType: actor.actorType,
    actorId: actor.actorId,
    businessConfigVersionId,
    businessConfigKey: config.businessConfigKey,
    businessConfigVersion: config.businessConfigVersion
  };
  const metadataBase = compactUndefinedValues({
    businessConfigVersionId,
    businessConfigKey: config.businessConfigKey,
    businessConfigVersion: config.businessConfigVersion,
    actorType: actor.actorType,
    actorId: actor.actorId,
    actorLabel: actor.actorLabel ?? undefined,
    occurredAt: now.toISOString(),
    policyEventKey,
    sourceAiResultId: aiResult.id,
    aiPrimaryCategoryKey: aiResult.primaryCategoryKey,
    aiSuggestedRouteTargetKey: aiResult.suggestedRoute?.routeTargetKey ?? null,
    policyRouteTargetKey: evaluation.routeTargetKey,
    policyDecision: evaluation.decision,
    policyOutcome: outcome,
    policyConfidence: aiResult.confidence,
    aiConfidence: aiResult.confidence,
    autoRouteThreshold: config.confidencePolicy.autoRouteMinConfidence,
    blockingReasons: evaluation.blockingReasons,
    riskFlagKeys: evaluation.riskFlagKeys,
    reviewReasonKeys: evaluation.reviewReasonKeys,
    requiredFieldOutcome: evaluation.requiredFieldOutcome,
    blockingRiskOutcome: evaluation.blockingRiskOutcome,
    canonicalStateChanged: true,
    configVersion: config.businessConfigVersion,
    secondaryReasons: evaluation.secondaryReasonKeys
  });
  const events: CreateInquiryEventRepositoryInput[] = [
    {
      ...base,
      eventType: "route_decided",
      metadata: {
        ...metadataBase,
        previousDecision: previousSnapshot?.routeResult.decision ?? null,
        decision: evaluation.decision,
        routeTargetKey: evaluation.routeTargetKey,
        ownerId: null,
        workflowKey: null,
        assignmentMode: "rule_based",
        holdReasonKey: evaluation.holdReasonKey,
        reason: evaluation.reason,
        missingFieldKeys: evaluation.missingFieldKeys
      },
      occurredAt: nextTimestamp()
    }
  ];

  if (evaluation.decision === "held" && evaluation.holdReasonKey) {
    events.push({
      ...base,
      eventType: "hold_created",
      metadata: {
        ...metadataBase,
        previousHoldReasonKey: previousSnapshot?.routeResult.holdReasonKey ?? null,
        holdReasonKey: evaluation.holdReasonKey,
        reason: evaluation.reason,
        missingFieldKeys: evaluation.missingFieldKeys,
        assignmentMode: "rule_based"
      },
      occurredAt: nextTimestamp()
    });
  }

  if (inquiry.status !== evaluation.status) {
    events.push({
      ...base,
      eventType: "status_changed",
      metadata: {
        ...metadataBase,
        fromStatus: inquiry.status,
        toStatus: evaluation.status,
        reason: evaluation.reason,
        accepted: true
      },
      occurredAt: nextTimestamp()
    });
  }

  return events;
}

async function savePolicySnapshot(
  qualificationRepository: QualificationRepository,
  input: PersistQualificationInput,
  options: Parameters<NonNullable<QualificationRepository["saveSnapshotWithEvents"]>>[1]
) {
  if (!qualificationRepository.saveSnapshotWithEvents) {
    throw new RoutingPolicyConflictError(
      "Qualification repository must support atomic event persistence."
    );
  }

  try {
    return await qualificationRepository.saveSnapshotWithEvents(input, options);
  } catch (error) {
    if (error instanceof QualificationRepositoryConflictError) {
      throw new RoutingPolicyConflictError(error.message);
    }

    throw error;
  }
}

function buildWrittenResult(input: {
  inquiry: InquiryRecord;
  updatedInquiry: InquiryRecord;
  config: BusinessConfiguration;
  businessConfigVersionId: string;
  currentAiResult: AiQualificationResultRecord;
  saved: SavedQualificationSnapshot;
  evaluation: PolicyEvaluation;
}): RoutingPolicyResult {
  return {
    inquiry: input.updatedInquiry,
    qualification: input.saved.qualification,
    routeResult: input.saved.routeResult,
    sourceAiResultId: input.currentAiResult.id,
    decision: input.evaluation.decision,
    outcome: input.evaluation.decision === "routed" ? "auto_routed" : "held_for_review",
    routeTargetKey: input.evaluation.routeTargetKey,
    holdReasonKey: input.evaluation.holdReasonKey,
    primaryReasonKey: input.evaluation.primaryReasonKey,
    secondaryReasonKeys: input.evaluation.secondaryReasonKeys,
    assignmentMode: "rule_based",
    aiConfidence: input.currentAiResult.confidence,
    policyConfidence: input.currentAiResult.confidence,
    autoRouteMinConfidence: input.config.confidencePolicy.autoRouteMinConfidence,
    requiredFieldOutcome: input.evaluation.requiredFieldOutcome,
    blockingRiskOutcome: input.evaluation.blockingRiskOutcome,
    reason: input.evaluation.reason,
    blockingReasons: input.evaluation.blockingReasons,
    missingFieldKeys: input.evaluation.missingFieldKeys,
    riskFlagKeys: input.evaluation.riskFlagKeys,
    reviewReasonKeys: input.evaluation.reviewReasonKeys,
    aiSuggestedRouteTargetKey: input.currentAiResult.suggestedRoute?.routeTargetKey ?? null,
    businessConfigVersionId: input.businessConfigVersionId,
    businessConfigKey: input.config.businessConfigKey,
    businessConfigVersion: input.config.businessConfigVersion,
    previousStatus: input.inquiry.status,
    currentStatus: input.updatedInquiry.status,
    canonicalStateChanged: true
  };
}

function buildNoWriteResult(input: {
  inquiry: InquiryRecord;
  config: BusinessConfiguration;
  businessConfigVersionId: string;
  currentAiResult: AiQualificationResultRecord | null;
  previousSnapshot: SavedQualificationSnapshot | null;
  primaryReasonKey: RoutingPolicyReasonKey;
  outcome: "no_current_ai_result" | "routing_input_required";
  requiredFieldOutcome: RoutingPolicyFieldOutcome;
  blockingRiskOutcome: RoutingPolicyRiskOutcome;
  reason: string;
}): RoutingPolicyResult {
  return {
    inquiry: input.inquiry,
    qualification: input.previousSnapshot?.qualification ?? null,
    routeResult: input.previousSnapshot?.routeResult ?? null,
    sourceAiResultId: input.currentAiResult?.id ?? null,
    decision: "no_change",
    outcome: input.outcome,
    routeTargetKey: input.previousSnapshot?.routeResult.routeTargetKey ?? null,
    holdReasonKey: input.primaryReasonKey,
    primaryReasonKey: input.primaryReasonKey,
    secondaryReasonKeys: [],
    assignmentMode: null,
    aiConfidence: input.currentAiResult?.confidence ?? null,
    policyConfidence: input.currentAiResult?.confidence ?? null,
    autoRouteMinConfidence: input.config.confidencePolicy.autoRouteMinConfidence,
    requiredFieldOutcome: input.requiredFieldOutcome,
    blockingRiskOutcome: input.blockingRiskOutcome,
    reason: input.reason,
    blockingReasons: [],
    missingFieldKeys: input.currentAiResult ? stableUnique(input.currentAiResult.missingFieldKeys) : [],
    riskFlagKeys: input.currentAiResult?.riskFlags.map((riskFlag) => riskFlag.riskKey).sort() ?? [],
    reviewReasonKeys: input.currentAiResult ? stableUnique(input.currentAiResult.reviewReasonKeys) : [],
    aiSuggestedRouteTargetKey: input.currentAiResult?.suggestedRoute?.routeTargetKey ?? null,
    businessConfigVersionId: input.businessConfigVersionId,
    businessConfigKey: input.config.businessConfigKey,
    businessConfigVersion: input.config.businessConfigVersion,
    previousStatus: input.inquiry.status,
    currentStatus: input.inquiry.status,
    canonicalStateChanged: false
  };
}

function buildConfigReferences(config: BusinessConfiguration) {
  return {
    categoryKeys: new Set(config.categories.map((category) => category.key)),
    fieldTypeByKey: new Map(config.fieldDefinitions.map((field) => [field.key, field.type] as const)),
    routeTargetKeys: new Set(config.routeTargets.map((target) => target.key)),
    holdReasonKeys: new Set(config.holdReasons.map((reason) => reason.key))
  };
}

function requiredFieldsForCategory(primaryCategoryKey: string, config: BusinessConfiguration) {
  return (
    config.requiredFieldRules.find((rule) => rule.categoryKey === primaryCategoryKey)?.fieldKeys ??
    []
  );
}

function selectBlockingHoldReason(
  aiResult: AiQualificationResultRecord,
  config: BusinessConfiguration,
  reviewReasonKeys: string[]
) {
  const configuredHoldReasons = new Set(config.holdReasons.map((reason) => reason.key));
  const explicitHoldReason = aiResult.riskFlags.find(
    (riskFlag) => riskFlag.holdReasonKey && configuredHoldReasons.has(riskFlag.holdReasonKey)
  )?.holdReasonKey;

  if (explicitHoldReason) {
    return explicitHoldReason;
  }

  const reviewKeys = new Set(reviewReasonKeys);

  if (reviewKeys.has("commitment_requested") || reviewKeys.has("commitment_review")) {
    return holdReasonOrFallback(config, "commitment_requested");
  }

  if (
    reviewKeys.has("technical_or_commercial_review") ||
    reviewKeys.has("technical_review") ||
    reviewKeys.has("commercial_review") ||
    reviewKeys.has("ai_requested_review")
  ) {
      return holdReasonOrFallback(config, "technical_or_commercial_review");
  }

  if (reviewKeys.has("enforced_human_review_required")) {
    return holdReasonOrFallback(config, "technical_or_commercial_review");
  }

  return holdReasonOrFallback(config, "urgent_or_sensitive");
}

function reviewReasonsRequiredByFlags(aiResult: AiQualificationResultRecord) {
  const reasons: string[] = [];

  if (aiResult.aiHumanReviewRequired) {
    reasons.push("ai_requested_review");
  }

  if (
    aiResult.enforcedHumanReviewRequired &&
    aiResult.reviewReasonKeys.length === 0 &&
    aiResult.riskFlags.length === 0
  ) {
    reasons.push("enforced_human_review_required");
  }

  return reasons;
}

function isBlockingReviewReason(key: string) {
  return ![
    "missing_required_fields",
    "staff_review_below_confidence",
    "human_escalation_below_confidence"
  ].includes(key);
}

function statusForHold(
  holdReasonKey: string,
  confidence: number | null,
  config: BusinessConfiguration
): InquiryStatus {
  if (confidence !== null && confidence < config.confidencePolicy.humanEscalationBelowConfidence) {
    return "Escalated";
  }

  if (["urgent_or_sensitive", "technical_or_commercial_review", "commitment_requested"].includes(holdReasonKey)) {
    return "Escalated";
  }

  if (holdReasonKey === "missing_required_fields") {
    return "Needs Info";
  }

  return "Ready for Review";
}

function holdReasonOrFallback(config: BusinessConfiguration, preferred: string) {
  const holdReasonKeys = new Set(config.holdReasons.map((reason) => reason.key));

  if (holdReasonKeys.has(preferred)) {
    return preferred;
  }

  if (holdReasonKeys.has("configuration_error")) {
    return "configuration_error";
  }

  return config.holdReasons[0]?.key ?? "configuration_error";
}

function normalizeFieldValue(
  value: string | number | boolean | null,
  fieldType: BusinessConfiguration["fieldDefinitions"][number]["type"]
) {
  if (value === null) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > FIELD_VALUE_MAX_LENGTH) {
      return null;
    }

    if (fieldType === "number" && !Number.isFinite(Number(trimmed))) {
      return null;
    }

    if (fieldType === "date" && Number.isNaN(new Date(trimmed).getTime())) {
      return null;
    }

    if (fieldType === "boolean" && !["true", "false"].includes(trimmed.toLowerCase())) {
      return null;
    }

    return trimmed;
  }

  if (fieldType === "number" && typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  if (fieldType === "boolean" && typeof value === "boolean") {
    return String(value);
  }

  return null;
}

function hasBoundedText(value: string | null) {
  return Boolean(value && value.trim().length > 0 && value.trim().length <= FIELD_VALUE_MAX_LENGTH);
}

function normalizePolicyActor(options: ApplyDeterministicRoutingPolicyOptions) {
  return {
    actorType: options.actorType ?? "system",
    actorId: options.actorId ?? POLICY_ACTOR_ID,
    actorLabel: options.actorLabel ?? POLICY_ACTOR_LABEL
  };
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

function stableUnique(values: string[]) {
  return [...new Set(values)].sort();
}

function sameStringArray(left: string[], right: string[]) {
  return JSON.stringify(stableUnique(left)) === JSON.stringify(stableUnique(right));
}

function resolveDependencies(dependencies: RoutingPolicyDependencies) {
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
      qualificationRepository:
        dependencies.qualificationRepository ??
        testDependencies?.qualificationRepository ??
        getQualificationRepository()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new RoutingPolicyConflictError(error.message);
    }

    throw error;
  }
}
