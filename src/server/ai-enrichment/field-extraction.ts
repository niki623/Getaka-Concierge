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
  type AiQualificationFieldSuggestion,
  type AiQualificationOutput,
  type AiQualificationResultRecord,
  type AiQualificationRiskFlag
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
const DEFAULT_FIELD_CONFIDENCE = 0.72;

export type InquiryFieldExtractionCandidate = {
  extractedFields: AiQualificationFieldSuggestion[];
  fieldRationale: string;
  fieldConfidence?: number;
  reviewReasonKeys?: string[];
  riskFlags?: AiQualificationRiskFlag[];
};

export type InquiryFieldExtractionAdapterInput = {
  inquiry: InquiryRecord;
  businessConfig: BusinessConfiguration;
  businessConfigVersionId: string;
  primaryCategoryKey: string;
  requiredFieldKeys: string[];
  messageText: string;
  sender: {
    name: string | null;
    identifier: string | null;
  };
  channel: InquiryRecord["channel"];
  attachmentReferences: AttachmentReferenceRecord[];
};

export interface InquiryFieldExtractionAdapter {
  extractFields(
    input: InquiryFieldExtractionAdapterInput
  ): Promise<InquiryFieldExtractionCandidate>;
}

export type FieldExtractionReadiness = {
  isComplete: boolean;
  followUpReady: boolean;
  commitmentReady: boolean;
};

export type ExtractConfiguredFieldsForInquiryOptions = {
  adapter?: InquiryFieldExtractionAdapter;
  actorType?: CreateInquiryEventRepositoryInput["actorType"];
  actorId?: string | null;
  actorLabel?: string | null;
};

export type InquiryFieldExtractionServiceDependencies = {
  inquiryRepository?: InquiryRepository;
  configRepository?: ConfigurationRepository;
  eventRepository?: InquiryEventRepository;
  aiQualificationRepository?: AiQualificationRepository;
  adapter?: InquiryFieldExtractionAdapter;
};

export type ExtractConfiguredFieldsForInquiryResult = {
  inquiry: InquiryRecord;
  aiQualification: AiQualificationResultRecord;
  validation: AiQualificationValidationResult;
  readiness: FieldExtractionReadiness;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
};

type FieldExtractionMappingResult = {
  output: AiQualificationOutput;
  readiness: FieldExtractionReadiness;
};

let testDependencies: InquiryFieldExtractionServiceDependencies | null = null;

export class InquiryFieldExtractionNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryFieldExtractionNotFoundError";
  }
}

export class InquiryFieldExtractionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryFieldExtractionConflictError";
  }
}

export async function extractConfiguredFieldsForInquiry(
  inquiryId: string,
  options: ExtractConfiguredFieldsForInquiryOptions = {},
  dependencies: InquiryFieldExtractionServiceDependencies = {}
): Promise<ExtractConfiguredFieldsForInquiryResult> {
  const resolved = resolveDependencies(dependencies);
  const inquiry = await resolved.inquiryRepository.findById(inquiryId);

  if (!inquiry) {
    throw new InquiryFieldExtractionNotFoundError(`Inquiry not found: ${inquiryId}.`);
  }

  const storedConfig = await resolved.configRepository.getVersion(
    inquiry.businessConfigKey,
    inquiry.businessConfigVersion
  );

  if (!storedConfig || storedConfig.id !== inquiry.businessConfigVersionId) {
    throw new InquiryFieldExtractionConflictError(
      `Inquiry configuration snapshot could not be loaded: ${inquiry.businessConfigKey}@${inquiry.businessConfigVersion}.`
    );
  }

  const currentResult = await resolved.aiQualificationRepository.findCurrentByInquiryId(inquiryId);
  const acceptedCurrentResult = requireAcceptedCurrentClassification(
    currentResult,
    inquiry,
    storedConfig.config
  );
  const primaryCategoryKey = acceptedCurrentResult.primaryCategoryKey;
  const requiredFieldKeys = requiredFieldsForCategory(primaryCategoryKey, storedConfig.config);
  const adapter = options.adapter ?? resolved.adapter;
  let candidateOutput: unknown;
  let mappedReadiness: FieldExtractionReadiness | null = null;

  try {
    const candidate = await adapter.extractFields({
      inquiry,
      businessConfig: storedConfig.config,
      businessConfigVersionId: storedConfig.id,
      primaryCategoryKey,
      requiredFieldKeys,
      messageText: boundText(inquiry.normalizedMessage || inquiry.originalMessage),
      sender: {
        name: inquiry.senderName,
        identifier: inquiry.senderIdentifier
      },
      channel: inquiry.channel,
      attachmentReferences: inquiry.attachmentReferences
    });
    const mapped = mapFieldExtractionCandidateToAiQualificationOutput(
      acceptedCurrentResult,
      candidate,
      storedConfig.config
    );
    candidateOutput = mapped.output;
    mappedReadiness = mapped.readiness;
  } catch (error) {
    candidateOutput = buildRejectedAdapterFailureOutput(
      acceptedCurrentResult,
      errorMessage(error)
    );
  }

  try {
    await requireCurrentResultUnchanged(
      resolved.aiQualificationRepository,
      inquiryId,
      acceptedCurrentResult.id
    );

    const result = await validateAndSaveAiQualificationOutput(
      {
        inquiryId,
        candidateOutput,
        candidateSource: "ai_adapter",
        actorType: options.actorType ?? "system",
        actorId: options.actorId ?? "field-extraction-service",
        actorLabel: options.actorLabel ?? "Field extraction service",
        suppressStatusMutation: true,
        auditReadiness: mappedReadiness ?? undefined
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
      readiness:
        result.validation.validationStatus === "accepted"
          ? mappedReadiness ?? readinessFromAiQualification(result.aiQualification)
          : defaultReadiness(),
      businessConfigVersionId: storedConfig.id,
      businessConfigKey: storedConfig.config.businessConfigKey,
      businessConfigVersion: storedConfig.config.businessConfigVersion
    };
  } catch (error) {
    if (error instanceof AiQualificationNotFoundError) {
      throw new InquiryFieldExtractionNotFoundError(error.message);
    }

    if (error instanceof AiQualificationConflictError) {
      throw new InquiryFieldExtractionConflictError(error.message);
    }

    throw error;
  }
}

export function mapFieldExtractionCandidateToAiQualificationOutput(
  baseResult: AiQualificationResultRecord,
  candidate: InquiryFieldExtractionCandidate,
  config: BusinessConfiguration
): FieldExtractionMappingResult {
  if (baseResult.validationStatus !== "accepted" || !baseResult.primaryCategoryKey) {
    throw new InquiryFieldExtractionConflictError("classification_required_first");
  }

  const extractedFields = candidate.extractedFields ?? [];
  const missingFieldKeys = computeMissingFieldKeys(
    baseResult.primaryCategoryKey,
    extractedFields,
    config
  );
  const riskFlags = dedupeRiskFlags([
    ...baseResult.riskFlags,
    ...(candidate.riskFlags ?? []),
    ...buildRiskFlags(candidate.reviewReasonKeys ?? [], config, candidate.fieldRationale)
  ]);
  const confidence = candidate.fieldConfidence ?? averageFieldConfidence(extractedFields);
  const readiness = computeReadiness(
    baseResult.primaryCategoryKey,
    extractedFields,
    missingFieldKeys,
    riskFlags,
    confidence,
    config
  );
  const humanReviewRequired =
    missingFieldKeys.length > 0 ||
    riskFlags.length > 0 ||
    confidence < config.confidencePolicy.staffReviewBelowConfidence ||
    !readiness.commitmentReady;

  return {
    output: {
      contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
      primaryCategoryKey: baseResult.primaryCategoryKey,
      secondaryTagKeys: baseResult.secondaryTagKeys,
      extractedFields,
      missingFieldKeys,
      confidence,
      confidenceRationale: boundRequiredText(
        candidate.fieldRationale,
        "Field extraction completed with bounded inquiry context."
      ),
      riskFlags,
      suggestedRoute: baseResult.suggestedRoute ?? {
        routeTargetKey: null,
        reason: "No prior route suggestion was available for field extraction.",
        confidence
      },
      humanReviewRequired,
      suggestedNextStep: {
        kind: "internal_note",
        text: nextStepText(readiness),
        requiresStaffApproval: true
      }
    },
    readiness
  };
}

export class ConfigKeywordFieldExtractionAdapter implements InquiryFieldExtractionAdapter {
  async extractFields(
    input: InquiryFieldExtractionAdapterInput
  ): Promise<InquiryFieldExtractionCandidate> {
    const messageText = input.messageText;
    const normalizedMessage = messageText.toLowerCase();
    const fields: AiQualificationFieldSuggestion[] = [];
    const fieldKeys = new Set(input.businessConfig.fieldDefinitions.map((field) => field.key));

    addField(
      fields,
      fieldKeys,
      textField(
        "customer_or_organization",
        inferCustomerName(messageText, input.sender.name),
        inferCustomerName(messageText, input.sender.name),
        "The inquiry or sender metadata names the customer or organization.",
        0.82
      )
    );

    const contactDetails = inferContactDetails(messageText, input.sender.identifier);
    addField(
      fields,
      fieldKeys,
      textField(
        "contact_details",
        contactDetails,
        contactDetails,
        "The inquiry or sender metadata includes contact details.",
        0.9
      )
    );

    addField(
      fields,
      fieldKeys,
      textField(
        "preferred_follow_up_channel",
        inferFollowUpChannel(contactDetails, input.channel),
        contactDetails || input.channel,
        "The available contact context indicates a follow-up channel.",
        0.78
      )
    );

    const location = inferLocation(messageText);
    addField(
      fields,
      fieldKeys,
      textField(
        "site_or_location",
        location,
        location,
        "The inquiry mentions a site, property, or location context.",
        0.82
      )
    );

    const requestText = inferRequestText(messageText);
    addField(
      fields,
      fieldKeys,
      textField(
        "needs_or_issue_description",
        requestText,
        requestText,
        "The inquiry describes the need or issue.",
        0.8
      )
    );
    addField(
      fields,
      fieldKeys,
      textField(
        "request_type",
        inferRequestType(normalizedMessage),
        requestText,
        "The request type is indicated by the inquiry language and selected category.",
        0.76
      )
    );

    const timeline = inferTimeline(messageText);
    addField(
      fields,
      fieldKeys,
      textField(
        "timeline_or_urgency",
        timeline,
        timeline,
        "The inquiry contains timing or urgency language.",
        0.8
      )
    );

    addField(
      fields,
      fieldKeys,
      textField(
        "current_stage",
        inferCurrentStage(normalizedMessage),
        inferCurrentStage(normalizedMessage),
        "The inquiry language indicates the current project stage.",
        0.74
      )
    );

    addField(
      fields,
      fieldKeys,
      textField(
        "stakeholders_involved",
        inferStakeholders(messageText),
        inferStakeholders(messageText),
        "The inquiry mentions additional stakeholders.",
        0.72
      )
    );

    const attachmentField = inferAttachmentField(messageText, input.attachmentReferences);
    addField(fields, fieldKeys, attachmentField);

    addField(
      fields,
      fieldKeys,
      textField(
        "property_type",
        inferPropertyType(normalizedMessage),
        inferPropertyType(normalizedMessage),
        "The inquiry names the property type.",
        0.76
      )
    );

    addField(
      fields,
      fieldKeys,
      textField(
        "equipment_or_area",
        inferEquipmentOrArea(messageText),
        inferEquipmentOrArea(messageText),
        "The inquiry names the equipment or area needing attention.",
        0.8
      )
    );

    return {
      extractedFields: fields,
      fieldConfidence: averageFieldConfidence(fields),
      fieldRationale: "Extracted configured fields from bounded inquiry text, sender/channel metadata, and attachment references only.",
      reviewReasonKeys: inferReviewReasonKeys(normalizedMessage, input.businessConfig)
    };
  }
}

export function setInquiryFieldExtractionServiceDependenciesForTests(
  dependencies: InquiryFieldExtractionServiceDependencies
) {
  testDependencies = dependencies;
}

export function resetInquiryFieldExtractionServiceDependenciesForTests() {
  testDependencies = null;
  resetFallbackInquiryRepositoryForTests();
  resetFallbackInquiryEventRepositoryForTests();
  resetFallbackAiQualificationRepositoryForTests();
}

function requireAcceptedCurrentClassification(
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
    !categoryKeys.has(currentResult.primaryCategoryKey)
  ) {
    throw new InquiryFieldExtractionConflictError(
      "classification_required_first: current accepted AI classification is required before field extraction."
    );
  }

  return currentResult as AiQualificationResultRecord & { primaryCategoryKey: string };
}

async function requireCurrentResultUnchanged(
  aiQualificationRepository: AiQualificationRepository,
  inquiryId: string,
  expectedResultId: string
) {
  const currentResult = await aiQualificationRepository.findCurrentByInquiryId(inquiryId);

  if (currentResult?.id !== expectedResultId) {
    throw new InquiryFieldExtractionConflictError(
      "classification_required_first: current AI result changed before field extraction could be saved."
    );
  }
}

function resolveDependencies(dependencies: InquiryFieldExtractionServiceDependencies) {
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
        new ConfigKeywordFieldExtractionAdapter()
    };
  } catch (error) {
    if (error instanceof ConfigurationValidationError) {
      throw new InquiryFieldExtractionConflictError(error.message);
    }

    throw error;
  }
}

function computeMissingFieldKeys(
  primaryCategoryKey: string,
  extractedFields: AiQualificationFieldSuggestion[],
  config: BusinessConfiguration
) {
  const requiredFieldKeys = requiredFieldsForCategory(primaryCategoryKey, config);
  const extractedFieldByKey = new Map(
    extractedFields.map((field) => [field.fieldKey, field] as const)
  );

  return requiredFieldKeys.filter((fieldKey) => {
    const extractedField = extractedFieldByKey.get(fieldKey);

    return !extractedField || !fieldCoversRequiredField(extractedField, config);
  });
}

function computeReadiness(
  primaryCategoryKey: string,
  extractedFields: AiQualificationFieldSuggestion[],
  missingFieldKeys: string[],
  riskFlags: AiQualificationRiskFlag[],
  confidence: number,
  config: BusinessConfiguration
): FieldExtractionReadiness {
  const isComplete = missingFieldKeys.length === 0;
  const coveredFieldKeys = new Set(
    extractedFields
      .filter((field) => fieldCoversRequiredField(field, config))
      .map((field) => field.fieldKey)
  );
  const hasContactContext =
    coveredFieldKeys.has("contact_details") ||
    coveredFieldKeys.has("preferred_follow_up_channel");
  const hasRequestContext = [
    "needs_or_issue_description",
    "request_type",
    "equipment_or_area",
    "current_stage"
  ].some((fieldKey) => coveredFieldKeys.has(fieldKey));
  const hasUnsafeCommitmentRisk = riskFlags.some((riskFlag) =>
    /commitment|technical|commercial|urgent|sensitive|estimate|procurement|compliance/.test(
      `${riskFlag.riskKey} ${riskFlag.holdReasonKey ?? ""}`.toLowerCase()
    )
  );

  return {
    isComplete,
    followUpReady: hasContactContext && (hasRequestContext || primaryCategoryKey === "general_inquiry"),
    commitmentReady:
      isComplete &&
      confidence >= config.confidencePolicy.staffReviewBelowConfidence &&
      riskFlags.length === 0 &&
      !hasUnsafeCommitmentRisk
  };
}

function readinessFromAiQualification(
  aiQualification: AiQualificationResultRecord
): FieldExtractionReadiness {
  const isComplete = aiQualification.missingFieldKeys.length === 0;

  return {
    isComplete,
    followUpReady: isComplete || aiQualification.extractedFields.length > 0,
    commitmentReady:
      isComplete &&
      !aiQualification.enforcedHumanReviewRequired &&
      aiQualification.riskFlags.length === 0
  };
}

function defaultReadiness(): FieldExtractionReadiness {
  return {
    isComplete: false,
    followUpReady: false,
    commitmentReady: false
  };
}

function fieldCoversRequiredField(
  field: AiQualificationFieldSuggestion,
  config: BusinessConfiguration
) {
  if (field.valueMode === "provided") {
    const definition = config.fieldDefinitions.find((item) => item.key === field.fieldKey);

    if (!definition) {
      return false;
    }

    return (
      hasProvidedFieldValue(field.value) &&
      fieldValueMatchesType(field.value, definition.type) &&
      field.confidence >= config.confidencePolicy.staffReviewBelowConfidence
    );
  }

  return field.valueMode === "not_applicable" && hasRequiredText(field.rationale);
}

function requiredFieldsForCategory(primaryCategoryKey: string, config: BusinessConfiguration) {
  return (
    config.requiredFieldRules.find((rule) => rule.categoryKey === primaryCategoryKey)
      ?.fieldKeys ?? []
  );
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

  return reviewReasonKeys.map((key) => {
    const escalationRule = escalationRuleByKey.get(key);
    const holdReasonKey = escalationRule?.holdReasonKey ?? (holdReasonKeys.has(key) ? key : null);

    return {
      riskKey: key,
      holdReasonKey,
      severity: riskSeverityForKey(key),
      evidence: boundRequiredText(rationale, "Extraction requires staff review.")
    };
  });
}

function dedupeRiskFlags(riskFlags: AiQualificationRiskFlag[]) {
  const deduped = new Map<string, AiQualificationRiskFlag>();

  for (const riskFlag of riskFlags) {
    deduped.set(riskFlag.riskKey, riskFlag);
  }

  return [...deduped.values()];
}

function inferReviewReasonKeys(messageText: string, config: BusinessConfiguration) {
  const keys: string[] = [];

  for (const rule of config.escalationRules) {
    if (rule.triggers.some((trigger) => messageMatchesTrigger(messageText, trigger))) {
      keys.push(rule.key);
    }
  }

  if (
    [
      "quote",
      "estimate",
      "price",
      "pricing",
      "availability",
      "installation date",
      "install date",
      "arrival time",
      "service resolution",
      "resolution",
      "resolve",
      "technical",
      "commercial",
      "procurement",
      "compliance",
      "sensitive"
    ].some((token) => messageText.includes(token))
  ) {
    const key = selectConfiguredReviewKey(config, [
      "commitment_review",
      "estimate_commitment_review",
      "technical_or_commercial_review",
      "commitment_requested"
    ]);

    if (key) {
      keys.push(key);
    }
  }

  if (
    ["urgent", "emergency", "today", "asap", "same-day", "same day", "sensitive"].some(
      (token) => messageText.includes(token)
    )
  ) {
    const key = selectConfiguredReviewKey(config, [
      "urgent_service_review",
      "urgent_or_sensitive"
    ]);

    if (key) {
      keys.push(key);
    }
  }

  return [...new Set(keys)];
}

function selectConfiguredReviewKey(config: BusinessConfiguration, preferredKeys: string[]) {
  const configuredKeys = new Set([
    ...config.escalationRules.map((rule) => rule.key),
    ...config.holdReasons.map((reason) => reason.key)
  ]);

  return preferredKeys.find((key) => configuredKeys.has(key)) ?? null;
}

function buildRejectedAdapterFailureOutput(
  baseResult: AiQualificationResultRecord,
  message: string
) {
  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey: baseResult.primaryCategoryKey ?? "",
    secondaryTagKeys: baseResult.secondaryTagKeys,
    extractedFields: [],
    missingFieldKeys: [],
    confidence: 0,
    confidenceRationale: boundRequiredText(
      message,
      "Field extraction adapter output could not be used."
    ),
    riskFlags: [],
    suggestedRoute: baseResult.suggestedRoute ?? {
      routeTargetKey: null,
      reason: "Field extraction adapter output could not be used.",
      confidence: 0
    },
    humanReviewRequired: true,
    suggestedNextStep: {
      kind: "internal_note",
      text: "Review the field extraction adapter failure before customer follow-up.",
      requiresStaffApproval: true
    }
  };
}

function addField(
  fields: AiQualificationFieldSuggestion[],
  configuredFieldKeys: Set<string>,
  field: AiQualificationFieldSuggestion | null
) {
  if (!field || !configuredFieldKeys.has(field.fieldKey)) {
    return;
  }

  if (fields.some((existingField) => existingField.fieldKey === field.fieldKey)) {
    return;
  }

  fields.push(field);
}

function textField(
  fieldKey: string,
  value: string | null,
  sourceText: string | null,
  rationale: string,
  confidence: number
): AiQualificationFieldSuggestion | null {
  if (!value || !sourceText) {
    return null;
  }

  return {
    fieldKey,
    value: boundRequiredText(value, value),
    valueMode: "provided",
    confidence,
    sourceText: boundRequiredText(sourceText, value),
    rationale: boundRequiredText(rationale, "Field was present in bounded inquiry context.")
  };
}

function inferCustomerName(messageText: string, senderName: string | null) {
  const explicitName = matchFirst(messageText, [
    /\b(?:from|for)\s+([A-Z][A-Za-z0-9&.' -]{1,60})\b/,
    /^([A-Z][A-Za-z0-9&.' -]{1,60})\s+(?:needs?|requires?|is|asks?)\b/
  ]);

  return explicitName ?? senderName;
}

function inferContactDetails(messageText: string, senderIdentifier: string | null) {
  return (
    matchFirst(messageText, [
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
      /(?:\+?\d[\d ().-]{7,}\d)/
    ]) ?? senderIdentifier
  );
}

function inferFollowUpChannel(contactDetails: string | null, channel: string) {
  if (contactDetails?.includes("@")) {
    return "Email";
  }

  if (contactDetails && /\d/.test(contactDetails)) {
    return "Phone";
  }

  if (channel === "demo") {
    return null;
  }

  return channel;
}

function inferLocation(messageText: string) {
  return matchFirst(messageText, [
    /\bat\s+([A-Z][A-Za-z0-9&.' -]{1,80}?)(?:\s+(?:next|this|today|tomorrow|on|by|for|with)|[.!?,]|$)/,
    /\bin\s+([A-Z][A-Za-z0-9&.' -]{1,80}?)(?:\s+(?:next|this|today|tomorrow|on|by|for|with)|[.!?,]|$)/,
    /\b(?:site|location|address|property)\s*(?:is|:)?\s*([A-Z][A-Za-z0-9&.' -]{1,80})(?:[.!?,]|$)/
  ]);
}

function inferRequestText(messageText: string) {
  const request = matchFirst(messageText, [
    /\bneeds?\s+(?:help\s+with\s+)?([a-zA-Z0-9&.' -]{3,120}?)(?:\s+(?:at|in|next|this|today|tomorrow|by|with)|[.!?,]|$)/i,
    /\b(?:repair|service|visit|inspection|install|installation|maintenance|quote|estimate)\b[^.!?]{0,80}/i
  ]);

  return request;
}

function inferRequestType(normalizedMessage: string) {
  if (normalizedMessage.includes("quote") || normalizedMessage.includes("estimate")) {
    return "quote request";
  }

  if (normalizedMessage.includes("repair")) {
    return "repair request";
  }

  if (normalizedMessage.includes("service") || normalizedMessage.includes("visit")) {
    return "service visit";
  }

  if (normalizedMessage.includes("install")) {
    return "installation";
  }

  return null;
}

function inferTimeline(messageText: string) {
  return matchFirst(messageText, [
    /\b(next\s+week|this\s+week|today|tomorrow|asap|same-day|urgent)\b/i,
    /\b(?:by|on)\s+([A-Z][a-z]+\s+\d{1,2}|\d{4}-\d{2}-\d{2})\b/
  ]);
}

function inferCurrentStage(normalizedMessage: string) {
  if (normalizedMessage.includes("planning")) {
    return "planning";
  }

  if (normalizedMessage.includes("design")) {
    return "design";
  }

  if (normalizedMessage.includes("installation") || normalizedMessage.includes("install")) {
    return "installation";
  }

  return null;
}

function inferStakeholders(messageText: string) {
  return matchFirst(messageText, [
    /\bwith\s+([A-Z][A-Za-z0-9&.' -]{1,80})(?:[.!?,]|$)/,
    /\bstakeholders?\s*(?:include|:)?\s*([A-Z][A-Za-z0-9&.' -]{1,80})(?:[.!?,]|$)/
  ]);
}

function inferAttachmentField(
  messageText: string,
  attachmentReferences: AttachmentReferenceRecord[]
): AiQualificationFieldSuggestion | null {
  const attachmentLabels = attachmentReferences
    .map((reference) => reference.label || reference.type)
    .filter(Boolean);
  const explicitAttachmentText = matchFirst(messageText, [
    /\b(photos?\s+attached|documents?\s+attached|screenshots?\s+attached|drawings?\s+attached|files?\s+attached)\b/i
  ]);

  if (attachmentLabels.length === 0 && !explicitAttachmentText) {
    return null;
  }

  const value = attachmentLabels.length > 0 ? attachmentLabels.join(", ") : explicitAttachmentText;

  return {
    fieldKey: "available_documents_or_media",
    value: boundRequiredText(value, "attachment reference"),
    valueMode: "provided",
    confidence: attachmentLabels.length > 0 ? 0.9 : 0.74,
    sourceText: boundRequiredText(
      explicitAttachmentText ?? value,
      "attachment reference metadata"
    ),
    rationale:
      "Attachment reference or attachment language was present; file contents were not processed."
  };
}

function inferPropertyType(normalizedMessage: string) {
  return matchKeyword(normalizedMessage, ["condo", "house", "apartment", "office", "warehouse"]);
}

function inferEquipmentOrArea(messageText: string) {
  return matchFirst(messageText, [
    /\b(AC|HVAC|heater|furnace|plumbing|roof|kitchen|bathroom|electrical|equipment)\b/i
  ]);
}

function matchKeyword(value: string, keywords: string[]) {
  return keywords.find((keyword) => value.includes(keyword)) ?? null;
}

function matchFirst(value: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = value.match(pattern);

    if (match?.[1]) {
      return match[1].trim();
    }

    if (match?.[0]) {
      return match[0].trim();
    }
  }

  return null;
}

function messageMatchesTrigger(messageText: string, trigger: string) {
  const normalizedTrigger = trigger.trim().toLowerCase();

  if (!normalizedTrigger) {
    return false;
  }

  if (messageText.includes(normalizedTrigger)) {
    return true;
  }

  const triggerTokens = normalizedTrigger
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 3);

  return triggerTokens.length > 0 && triggerTokens.every((token) => messageText.includes(token));
}

function hasProvidedFieldValue(value: AiQualificationFieldSuggestion["value"]) {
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
  value: AiQualificationFieldSuggestion["value"],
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

function averageFieldConfidence(fields: AiQualificationFieldSuggestion[]) {
  if (fields.length === 0) {
    return DEFAULT_FIELD_CONFIDENCE;
  }

  return (
    fields.reduce((total, field) => total + field.confidence, 0) / fields.length
  );
}

function nextStepText(readiness: FieldExtractionReadiness) {
  if (!readiness.followUpReady) {
    return "Review extracted field suggestions before customer follow-up.";
  }

  if (!readiness.commitmentReady) {
    return "Review extracted fields and missing required information before customer follow-up.";
  }

  return "Review extracted field suggestions before downstream handling.";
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

function boundText(value: string) {
  return value.slice(0, BOUNDED_INQUIRY_TEXT_MAX_LENGTH);
}

function boundRequiredText(value: string | null | undefined, fallback: string) {
  const text = typeof value === "string" ? value.trim() : "";
  return (text.length > 0 ? text : fallback).slice(0, BOUNDED_RATIONALE_MAX_LENGTH);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Field extraction adapter output could not be used.";
}
