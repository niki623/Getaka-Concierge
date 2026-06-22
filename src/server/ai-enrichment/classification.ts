import { getConfigurationRepository } from "../configuration/repository";
import {
  ConfigurationValidationError,
  type ConfigurationRepository
} from "../configuration/types";
import type { BusinessConfiguration } from "../configuration/schema";
import { getInquiryRepository, resetFallbackInquiryRepositoryForTests } from "../inquiries/repository";
import type { InquiryRecord, InquiryRepository } from "../inquiries/types";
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
  type AiQualificationRiskFlag,
  type AiQualificationResultRecord
} from "./schema";
import {
  AiQualificationConflictError,
  AiQualificationNotFoundError,
  type AiQualificationValidationResult,
  validateAndSaveAiQualificationOutput
} from "./service";
import type { AiQualificationRepository } from "./types";

const BOUNDED_INQUIRY_TEXT_MAX_LENGTH = 2_000;
const BOUNDED_RATIONALE_MAX_LENGTH = 500;

export type InquiryClassificationCandidate = {
  primaryCategoryKey: string;
  secondaryTagKeys: string[];
  confidence: number;
  rationale: string;
  reviewRequired: boolean;
  suggestedRoute?: {
    routeTargetKey: string | null;
    rationale: string;
  };
  reviewReasonKeys?: string[];
};

export type ClassificationVocabulary = {
  categories: BusinessConfiguration["categories"];
  routeTargets: BusinessConfiguration["routeTargets"];
  routingRules: BusinessConfiguration["routingRules"];
  holdReasons: BusinessConfiguration["holdReasons"];
  escalationRules: BusinessConfiguration["escalationRules"];
  confidencePolicy: BusinessConfiguration["confidencePolicy"];
};

export type InquiryClassificationAdapterInput = {
  inquiry: InquiryRecord;
  businessConfig: BusinessConfiguration;
  businessConfigVersionId: string;
  messageText: string;
  vocabulary: ClassificationVocabulary;
};

export interface InquiryClassificationAdapter {
  classify(input: InquiryClassificationAdapterInput): Promise<InquiryClassificationCandidate>;
}

export type ClassifyInquiryOptions = {
  adapter?: InquiryClassificationAdapter;
  actorType?: CreateInquiryEventRepositoryInput["actorType"];
  actorId?: string | null;
  actorLabel?: string | null;
};

export type InquiryClassificationServiceDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
  aiQualificationRepository?: AiQualificationRepository;
  adapter?: InquiryClassificationAdapter;
};

export type ClassifyInquiryResult = {
  inquiry: InquiryRecord;
  aiQualification: AiQualificationResultRecord;
  validation: AiQualificationValidationResult;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
};

let testDependencies: InquiryClassificationServiceDependencies | null = null;

export class InquiryClassificationNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryClassificationNotFoundError";
  }
}

export class InquiryClassificationConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryClassificationConflictError";
  }
}

export async function classifyInquiryUsingConfig(
  inquiryId: string,
  options: ClassifyInquiryOptions = {},
  dependencies: InquiryClassificationServiceDependencies = {}
): Promise<ClassifyInquiryResult> {
  const resolved = resolveDependencies(dependencies);
  const inquiry = await resolved.inquiryRepository.findById(inquiryId);

  if (!inquiry) {
    throw new InquiryClassificationNotFoundError(`Inquiry not found: ${inquiryId}.`);
  }

  const storedConfig = await resolved.configRepository.getVersion(
    inquiry.businessConfigKey,
    inquiry.businessConfigVersion
  );

  if (!storedConfig || storedConfig.id !== inquiry.businessConfigVersionId) {
    throw new InquiryClassificationConflictError(
      `Inquiry configuration snapshot could not be loaded: ${inquiry.businessConfigKey}@${inquiry.businessConfigVersion}.`
    );
  }

  const adapter = options.adapter ?? resolved.adapter;
  let candidateOutput: unknown;

  try {
    const candidate = await adapter.classify({
      inquiry,
      businessConfig: storedConfig.config,
      businessConfigVersionId: storedConfig.id,
      messageText: boundText(inquiry.normalizedMessage || inquiry.originalMessage),
      vocabulary: buildClassificationVocabulary(storedConfig.config)
    });
    candidateOutput = mapClassificationCandidateToAiQualificationOutput(
      candidate,
      storedConfig.config
    );
  } catch (error) {
    candidateOutput = buildRejectedAdapterFailureOutput(errorMessage(error));
  }

  try {
    const result = await validateAndSaveAiQualificationOutput(
      {
        inquiryId,
        candidateOutput,
        candidateSource: "ai_adapter",
        actorType: options.actorType ?? "system",
        actorId: options.actorId ?? "classification-service",
        actorLabel: options.actorLabel ?? "Inquiry classification service"
      },
      {
        inquiryRepository: resolved.inquiryRepository,
        configRepository: resolved.configRepository,
        eventRepository: resolved.eventRepository,
        aiQualificationRepository: resolved.aiQualificationRepository
      }
    );

    return {
      ...result,
      businessConfigVersionId: storedConfig.id,
      businessConfigKey: storedConfig.config.businessConfigKey,
      businessConfigVersion: storedConfig.config.businessConfigVersion
    };
  } catch (error) {
    if (error instanceof AiQualificationNotFoundError) {
      throw new InquiryClassificationNotFoundError(error.message);
    }

    if (error instanceof AiQualificationConflictError) {
      throw new InquiryClassificationConflictError(error.message);
    }

    throw error;
  }
}

export function mapClassificationCandidateToAiQualificationOutput(
  candidate: InquiryClassificationCandidate,
  config: BusinessConfiguration
): AiQualificationOutput {
  const categoryKeys = new Set(config.categories.map((category) => category.key));
  const primaryCategoryKey = selectPrimaryCategoryKey(candidate, config, categoryKeys);
  const routeTargetKey = resolveSuggestedRouteTargetKey(
    candidate,
    primaryCategoryKey,
    config
  );
  const confidence = candidate.confidence;
  const reviewReasonKeys = buildReviewReasonKeys(candidate, config);
  const riskFlags = buildRiskFlags(reviewReasonKeys, config, candidate.rationale);
  const humanReviewRequired =
    Boolean(candidate.reviewRequired) ||
    confidence < config.confidencePolicy.staffReviewBelowConfidence ||
    riskFlags.length > 0;

  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey,
    secondaryTagKeys: candidate.secondaryTagKeys ?? [],
    extractedFields: [],
    missingFieldKeys: requiredFieldsForCategory(primaryCategoryKey, config),
    confidence,
    confidenceRationale: boundRequiredText(candidate.rationale, "Classification rationale unavailable."),
    riskFlags,
    suggestedRoute: {
      routeTargetKey,
      reason: boundRequiredText(
        candidate.suggestedRoute?.rationale ??
          routeReasonForCategory(primaryCategoryKey, routeTargetKey),
        "Classification route suggestion requires staff review."
      ),
      confidence
    },
    humanReviewRequired,
    suggestedNextStep: {
      kind: "internal_note",
      text: nextStepText(humanReviewRequired),
      requiresStaffApproval: true
    }
  };
}

export function buildClassificationVocabulary(
  config: BusinessConfiguration
): ClassificationVocabulary {
  return {
    categories: config.categories,
    routeTargets: config.routeTargets,
    routingRules: config.routingRules,
    holdReasons: config.holdReasons,
    escalationRules: config.escalationRules,
    confidencePolicy: config.confidencePolicy
  };
}

export class ConfigKeywordClassificationAdapter implements InquiryClassificationAdapter {
  async classify(input: InquiryClassificationAdapterInput): Promise<InquiryClassificationCandidate> {
    const messageText = input.messageText.toLowerCase();
    const categoryScores = input.vocabulary.categories
      .filter((category) => category.key !== "human_escalation")
      .map((category) => ({
        category,
        score: scoreCategory(category, messageText)
      }))
      .sort((left, right) => right.score - left.score);
    const best = categoryScores[0];
    const hasFit = Boolean(best && best.score > 0);
    const fallbackCategory =
      input.vocabulary.categories.find((category) => category.key === "human_escalation") ??
      input.vocabulary.categories.find((category) => category.key === "general_inquiry") ??
      input.vocabulary.categories[0];
    const primaryCategoryKey = hasFit ? best.category.key : fallbackCategory.key;
    const confidence = hasFit ? Math.min(0.95, 0.55 + best.score * 0.1) : 0.45;
    const secondaryTagKeys = categoryScores
      .filter((item) => item.category.key !== primaryCategoryKey && item.score > 0)
      .slice(0, 3)
      .map((item) => item.category.key);
    const reviewReasonKeys = inferReviewReasonKeys(messageText, input.vocabulary);

    return {
      primaryCategoryKey,
      secondaryTagKeys,
      confidence,
      rationale: hasFit
        ? `Matched inquiry language to configured category '${primaryCategoryKey}'.`
        : "No configured category had enough keyword evidence for confident classification.",
      reviewRequired:
        !hasFit ||
        confidence < input.vocabulary.confidencePolicy.staffReviewBelowConfidence ||
        reviewReasonKeys.length > 0,
      reviewReasonKeys
    };
  }
}

export function setInquiryClassificationServiceDependenciesForTests(
  dependencies: InquiryClassificationServiceDependencies
) {
  testDependencies = dependencies;
}

export function resetInquiryClassificationServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
  resetFallbackAiQualificationRepositoryForTests();
}

function resolveDependencies(dependencies: InquiryClassificationServiceDependencies) {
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
        new ConfigKeywordClassificationAdapter()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new InquiryClassificationConflictError(error.message);
    }

    throw error;
  }
}

function selectPrimaryCategoryKey(
  candidate: InquiryClassificationCandidate,
  config: BusinessConfiguration,
  categoryKeys: Set<string>
) {
  if (
    categoryKeys.has(candidate.primaryCategoryKey) &&
    candidate.confidence < config.confidencePolicy.humanEscalationBelowConfidence
  ) {
    return "human_escalation";
  }

  return candidate.primaryCategoryKey;
}

function resolveSuggestedRouteTargetKey(
  candidate: InquiryClassificationCandidate,
  primaryCategoryKey: string,
  config: BusinessConfiguration
) {
  const configuredRouteTargetKey =
    config.routingRules.find((rule) => rule.categoryKey === primaryCategoryKey)
      ?.routeTargetKey ?? null;

  if (candidate.suggestedRoute && Object.hasOwn(candidate.suggestedRoute, "routeTargetKey")) {
    const candidateRouteTargetKey = candidate.suggestedRoute.routeTargetKey;

    if (candidateRouteTargetKey) {
      return candidateRouteTargetKey;
    }
  }

  return configuredRouteTargetKey;
}

function buildReviewReasonKeys(
  candidate: InquiryClassificationCandidate,
  config: BusinessConfiguration
) {
  const keys = new Set(candidate.reviewReasonKeys ?? []);

  if (candidate.confidence < config.confidencePolicy.staffReviewBelowConfidence) {
    const lowConfidenceKey = selectConfiguredReviewKey(
      buildClassificationVocabulary(config),
      ["low_confidence_review", "low_confidence"]
    );

    if (lowConfidenceKey) {
      keys.add(lowConfidenceKey);
    }
  }

  return [...keys];
}

function buildRiskFlags(
  reviewReasonKeys: string[],
  config: BusinessConfiguration,
  rationale: string
): AiQualificationRiskFlag[] {
  const holdReasonKeys = new Set(config.holdReasons.map((reason) => reason.key));
  const escalationRuleByKey = new Map(
    config.escalationRules.map((rule) => [rule.key, rule] as const)
  );

  return [...new Set(reviewReasonKeys)].map((key) => {
    const escalationRule = escalationRuleByKey.get(key);
    const holdReasonKey = escalationRule?.holdReasonKey ?? (holdReasonKeys.has(key) ? key : null);

    return {
      riskKey: key,
      holdReasonKey,
      severity: riskSeverityForKey(key),
      evidence: boundRequiredText(rationale, "Classification requires staff review.")
    };
  });
}

function requiredFieldsForCategory(
  primaryCategoryKey: string,
  config: BusinessConfiguration
) {
  return (
    config.requiredFieldRules.find((rule) => rule.categoryKey === primaryCategoryKey)
      ?.fieldKeys ?? []
  );
}

function routeReasonForCategory(primaryCategoryKey: string, routeTargetKey: string | null) {
  return routeTargetKey
    ? `Configured routing rule maps '${primaryCategoryKey}' to '${routeTargetKey}'.`
    : `No configured route target exists for '${primaryCategoryKey}'.`;
}

function nextStepText(humanReviewRequired: boolean) {
  return humanReviewRequired
    ? "Review the classification suggestion before customer follow-up."
    : "Review the classification suggestion before downstream routing.";
}

function riskSeverityForKey(key: string): AiQualificationRiskFlag["severity"] {
  if (key.includes("urgent") || key.includes("escalation")) {
    return "high";
  }

  if (key.includes("commitment") || key.includes("technical")) {
    return "medium";
  }

  return "low";
}

function scoreCategory(
  category: BusinessConfiguration["categories"][number],
  messageText: string
) {
  const categoryText = `${category.key} ${category.label} ${category.description}`.toLowerCase();
  const semanticScore = SEMANTIC_SIGNALS.reduce((score, signal) => {
    const categoryMatches = signal.categoryTokens.some((token) => categoryText.includes(token));
    const messageMatches = signal.messageTokens.filter((token) => messageText.includes(token)).length;

    return score + (categoryMatches ? messageMatches : 0);
  }, 0);
  const directTokenScore = tokensFrom(categoryText).filter(
    (token) => token.length > 3 && messageText.includes(token)
  ).length;

  return semanticScore + directTokenScore;
}

function inferReviewReasonKeys(
  messageText: string,
  vocabulary: ClassificationVocabulary
) {
  const keys: Array<string | null> = [];

  for (const rule of vocabulary.escalationRules) {
    if (rule.triggers.some((trigger) => messageMatchesTrigger(messageText, trigger))) {
      keys.push(rule.key);
    }
  }

  if (
    ["quote", "price", "pricing", "availability", "technical", "procurement"].some((token) =>
      messageText.includes(token)
    )
  ) {
    keys.push(selectConfiguredReviewKey(vocabulary, ["commitment_review", "commitment_requested"]));
  }

  if (["urgent", "emergency", "today", "asap"].some((token) => messageText.includes(token))) {
    keys.push(
      selectConfiguredReviewKey(vocabulary, ["urgent_service_review", "urgent_or_sensitive"])
    );
  }

  return [...new Set(keys.filter((key): key is string => Boolean(key)))];
}

function selectConfiguredReviewKey(
  vocabulary: ClassificationVocabulary,
  preferredKeys: string[]
) {
  const configuredKeys = new Set([
    ...vocabulary.escalationRules.map((rule) => rule.key),
    ...vocabulary.holdReasons.map((reason) => reason.key)
  ]);

  return preferredKeys.find((key) => configuredKeys.has(key)) ?? null;
}

function tokensFrom(value: string) {
  return value
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function messageMatchesTrigger(messageText: string, trigger: string) {
  const normalizedTrigger = trigger.trim().toLowerCase();

  if (!normalizedTrigger) {
    return false;
  }

  if (messageText.includes(normalizedTrigger)) {
    return true;
  }

  const triggerTokens = tokensFrom(normalizedTrigger).filter((token) => token.length > 3);

  return triggerTokens.length > 0 && triggerTokens.every((token) => messageText.includes(token));
}

function boundText(value: string) {
  return value.slice(0, BOUNDED_INQUIRY_TEXT_MAX_LENGTH);
}

function boundRequiredText(value: string, fallback: string) {
  const text = typeof value === "string" ? value.trim() : "";
  return (text.length > 0 ? text : fallback).slice(0, BOUNDED_RATIONALE_MAX_LENGTH);
}

function buildRejectedAdapterFailureOutput(message: string) {
  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey: "",
    secondaryTagKeys: [],
    extractedFields: [],
    missingFieldKeys: [],
    confidence: 0,
    confidenceRationale: boundRequiredText(
      message,
      "Classification adapter output could not be used."
    ),
    riskFlags: [],
    suggestedRoute: {
      routeTargetKey: null,
      reason: "Classification adapter output could not be used.",
      confidence: 0
    },
    humanReviewRequired: true,
    suggestedNextStep: {
      kind: "internal_note",
      text: "Review the classification adapter failure before customer follow-up.",
      requiresStaffApproval: true
    }
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Classification adapter output could not be used.";
}

const SEMANTIC_SIGNALS = [
  {
    categoryTokens: ["service", "job", "repair", "maintenance", "field"],
    messageTokens: ["service", "visit", "repair", "maintenance", "inspect", "inspection", "fix"]
  },
  {
    categoryTokens: ["appointment", "booking", "schedule", "front-desk"],
    messageTokens: ["book", "booking", "schedule", "appointment", "reschedule", "available"]
  },
  {
    categoryTokens: ["project", "scoped", "renovation", "implementation", "install"],
    messageTokens: ["project", "install", "installation", "setup", "renovation", "bigger job"]
  },
  {
    categoryTokens: ["sales", "product", "price", "commercial", "estimate"],
    messageTokens: ["quote", "price", "pricing", "estimate", "buy", "purchase", "product"]
  },
  {
    categoryTokens: ["support", "existing", "warranty", "follow-up"],
    messageTokens: ["support", "warranty", "follow up", "follow-up", "previous", "issue"]
  },
  {
    categoryTokens: ["general", "administrative"],
    messageTokens: ["question", "ask", "info", "information", "help"]
  }
] as const;
