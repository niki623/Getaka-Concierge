import { z } from "zod";
import { inquiryEventActorTypeSchema } from "../status-audit/schema";

export const AI_QUALIFICATION_CONTRACT_VERSION = "ai_qualification_contract_v1";

const ITEM_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
const ITEM_KEY_MAX_LENGTH = 160;
const BOUNDED_TEXT_MAX_LENGTH = 500;
const FIELD_SUGGESTION_MAX_COUNT = 50;
const TAG_MAX_COUNT = 10;
const RISK_FLAG_MAX_COUNT = 20;

type AiQualificationResultRecordState = {
  validationStatus: "accepted" | "rejected";
  primaryCategoryKey: string | null;
  secondaryTagKeys: unknown[];
  extractedFields: unknown[];
  missingFieldKeys: unknown[];
  confidence: number | null;
  confidenceRationale: string | null;
  riskFlags: unknown[];
  suggestedRoute: unknown | null;
  aiHumanReviewRequired: boolean | null;
  enforcedHumanReviewRequired: boolean;
  suggestedNextStep: unknown | null;
  failureReason: string | null;
  validationIssues: unknown[];
};

const itemKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(ITEM_KEY_MAX_LENGTH)
  .regex(ITEM_KEY_PATTERN, {
    message: "Keys must be lowercase snake_case."
  });

const boundedRequiredTextSchema = z.string().trim().min(1).max(BOUNDED_TEXT_MAX_LENGTH);
const boundedNullableTextSchema = z.union([boundedRequiredTextSchema, z.null()]);
const confidenceSchema = z.number().min(0).max(1);

export const aiQualificationFieldValueModeSchema = z.enum([
  "provided",
  "missing",
  "not_applicable"
]);

export const aiQualificationRiskSeveritySchema = z.enum(["low", "medium", "high"]);

export const aiSuggestedNextStepKindSchema = z.enum([
  "internal_note",
  "customer_follow_up_prompt"
]);

export const aiQualificationFieldSuggestionSchema = z
  .object({
    fieldKey: itemKeySchema,
    value: z.union([
      z.string().trim().max(BOUNDED_TEXT_MAX_LENGTH),
      z.number(),
      z.boolean(),
      z.null()
    ]),
    valueMode: aiQualificationFieldValueModeSchema,
    confidence: confidenceSchema,
    sourceText: boundedNullableTextSchema,
    rationale: boundedNullableTextSchema
  })
  .strict();

export const aiQualificationRiskFlagSchema = z
  .object({
    riskKey: itemKeySchema,
    holdReasonKey: itemKeySchema.nullable(),
    severity: aiQualificationRiskSeveritySchema,
    evidence: boundedRequiredTextSchema
  })
  .strict();

export const aiSuggestedRouteSchema = z
  .object({
    routeTargetKey: itemKeySchema.nullable(),
    reason: boundedRequiredTextSchema,
    confidence: confidenceSchema
  })
  .strict();

export const aiSuggestedNextStepSchema = z
  .object({
    kind: aiSuggestedNextStepKindSchema,
    text: boundedRequiredTextSchema,
    requiresStaffApproval: z.literal(true)
  })
  .strict();

export const aiQualificationOutputSchema = z
  .object({
    contractVersion: z.literal(AI_QUALIFICATION_CONTRACT_VERSION),
    primaryCategoryKey: itemKeySchema,
    secondaryTagKeys: z.array(itemKeySchema).max(TAG_MAX_COUNT),
    extractedFields: z.array(aiQualificationFieldSuggestionSchema).max(FIELD_SUGGESTION_MAX_COUNT),
    missingFieldKeys: z.array(itemKeySchema).max(FIELD_SUGGESTION_MAX_COUNT),
    confidence: confidenceSchema,
    confidenceRationale: boundedRequiredTextSchema,
    riskFlags: z.array(aiQualificationRiskFlagSchema).max(RISK_FLAG_MAX_COUNT),
    suggestedRoute: aiSuggestedRouteSchema,
    humanReviewRequired: z.boolean(),
    suggestedNextStep: aiSuggestedNextStepSchema
  })
  .strict()
  .superRefine((output, context) => {
    requireUniqueValues(output.secondaryTagKeys, "secondaryTagKeys", context);
    requireUniqueValues(
      output.extractedFields.map((field) => field.fieldKey),
      "extractedFields",
      context
    );
    requireUniqueValues(output.missingFieldKeys, "missingFieldKeys", context);
    requireUniqueValues(
      output.riskFlags.map((riskFlag) => riskFlag.riskKey),
      "riskFlags",
      context
    );

    if (output.secondaryTagKeys.includes(output.primaryCategoryKey)) {
      context.addIssue({
        code: "custom",
        path: ["secondaryTagKeys"],
        message: "Secondary tags must not repeat the primary category."
      });
    }
  });

export const aiQualificationValidationStatusSchema = z.enum(["accepted", "rejected"]);

export const aiQualificationFailureReasonSchema = z.enum([
  "schema_validation_failed",
  "unknown_config_key",
  "missing_required_output",
  "invalid_confidence",
  "unsafe_commitment_suggestion"
]);

export const aiQualificationCandidateSourceSchema = z.enum([
  "test_fixture",
  "demo_api",
  "ai_adapter"
]);

export const aiQualificationValidationIssueSchema = z
  .object({
    path: z.string().trim().min(1).max(160),
    message: z.string().trim().min(1).max(160)
  })
  .strict();

export const aiQualificationResultRecordSchema = z.object({
  id: z.string().min(1),
  inquiryId: z.string().min(1),
  businessConfigVersionId: z.string().min(1),
  businessConfigKey: z.string().min(1),
  businessConfigVersion: z.string().min(1),
  contractVersion: z.literal(AI_QUALIFICATION_CONTRACT_VERSION),
  validationStatus: aiQualificationValidationStatusSchema,
  primaryCategoryKey: itemKeySchema.nullable(),
  secondaryTagKeys: z.array(itemKeySchema),
  extractedFields: z.array(aiQualificationFieldSuggestionSchema),
  missingFieldKeys: z.array(itemKeySchema),
  confidence: confidenceSchema.nullable(),
  confidenceRationale: boundedRequiredTextSchema.nullable(),
  riskFlags: z.array(aiQualificationRiskFlagSchema),
  suggestedRoute: aiSuggestedRouteSchema.nullable(),
  aiHumanReviewRequired: z.boolean().nullable(),
  enforcedHumanReviewRequired: z.boolean(),
  suggestedNextStep: aiSuggestedNextStepSchema.nullable(),
  failureReason: aiQualificationFailureReasonSchema.nullable(),
  validationIssues: z.array(aiQualificationValidationIssueSchema),
  reviewReasonKeys: z.array(z.string().trim().min(1).max(160)),
  candidateSource: aiQualificationCandidateSourceSchema,
  actorType: inquiryEventActorTypeSchema,
  actorId: z.string().min(1).nullable(),
  actorLabel: z.string().min(1).nullable(),
  createdAt: z.date(),
  updatedAt: z.date()
}).superRefine((record, context) => {
  if (record.validationStatus === "accepted") {
    requireAcceptedRecordState(record, context);
    return;
  }

  requireRejectedRecordState(record, context);
});

export const aiQualificationAuthorityByField = {
  contractVersion: "audit-only",
  primaryCategoryKey: "system-validated",
  secondaryTagKeys: "system-validated",
  extractedFields: "system-validated",
  missingFieldKeys: "system-validated",
  confidence: "ai-suggested",
  confidenceRationale: "audit-only",
  riskFlags: "system-validated",
  suggestedRoute: "ai-suggested",
  humanReviewRequired: "ai-suggested",
  suggestedNextStep: "ai-suggested",
  enforcedHumanReviewRequired: "system-enforced",
  validationStatus: "audit-only"
} as const;

export type AiQualificationContractVersion = typeof AI_QUALIFICATION_CONTRACT_VERSION;
export type AiQualificationFieldValueMode = z.infer<typeof aiQualificationFieldValueModeSchema>;
export type AiQualificationRiskSeverity = z.infer<typeof aiQualificationRiskSeveritySchema>;
export type AiSuggestedNextStepKind = z.infer<typeof aiSuggestedNextStepKindSchema>;
export type AiQualificationFieldSuggestion = z.infer<typeof aiQualificationFieldSuggestionSchema>;
export type AiQualificationRiskFlag = z.infer<typeof aiQualificationRiskFlagSchema>;
export type AiSuggestedRoute = z.infer<typeof aiSuggestedRouteSchema>;
export type AiSuggestedNextStep = z.infer<typeof aiSuggestedNextStepSchema>;
export type AiQualificationOutput = z.infer<typeof aiQualificationOutputSchema>;
export type AiQualificationValidationStatus = z.infer<
  typeof aiQualificationValidationStatusSchema
>;
export type AiQualificationFailureReason = z.infer<typeof aiQualificationFailureReasonSchema>;
export type AiQualificationCandidateSource = z.infer<
  typeof aiQualificationCandidateSourceSchema
>;
export type AiQualificationValidationIssue = z.infer<
  typeof aiQualificationValidationIssueSchema
>;
export type AiQualificationResultRecord = z.infer<typeof aiQualificationResultRecordSchema>;
export type AiQualificationAuthority = typeof aiQualificationAuthorityByField;

function requireUniqueValues(
  values: string[],
  path: string,
  context: z.RefinementCtx
) {
  const seen = new Set<string>();

  values.forEach((value, index) => {
    if (seen.has(value)) {
      context.addIssue({
        code: "custom",
        path: [path, index],
        message: `Duplicate '${value}' is not allowed.`
      });
    }

    seen.add(value);
  });
}

function requireAcceptedRecordState(
  record: AiQualificationResultRecordState,
  context: z.RefinementCtx
) {
  if (!record.primaryCategoryKey) {
    addRecordStateIssue(context, ["primaryCategoryKey"], "Accepted results require a primary category.");
  }

  if (record.confidence === null) {
    addRecordStateIssue(context, ["confidence"], "Accepted results require confidence.");
  }

  if (record.confidenceRationale === null) {
    addRecordStateIssue(
      context,
      ["confidenceRationale"],
      "Accepted results require confidence rationale."
    );
  }

  if (record.suggestedRoute === null) {
    addRecordStateIssue(context, ["suggestedRoute"], "Accepted results require a suggested route.");
  }

  if (record.aiHumanReviewRequired === null) {
    addRecordStateIssue(
      context,
      ["aiHumanReviewRequired"],
      "Accepted results require the AI-authored review flag."
    );
  }

  if (record.suggestedNextStep === null) {
    addRecordStateIssue(
      context,
      ["suggestedNextStep"],
      "Accepted results require a suggested next step."
    );
  }

  if (record.failureReason !== null) {
    addRecordStateIssue(context, ["failureReason"], "Accepted results cannot have a failure reason.");
  }

  if (record.validationIssues.length > 0) {
    addRecordStateIssue(
      context,
      ["validationIssues"],
      "Accepted results cannot have validation issues."
    );
  }
}

function requireRejectedRecordState(
  record: AiQualificationResultRecordState,
  context: z.RefinementCtx
) {
  if (record.primaryCategoryKey !== null) {
    addRecordStateIssue(
      context,
      ["primaryCategoryKey"],
      "Rejected results cannot populate reporting summary fields."
    );
  }

  if (
    record.secondaryTagKeys.length > 0 ||
    record.extractedFields.length > 0 ||
    record.missingFieldKeys.length > 0 ||
    record.riskFlags.length > 0
  ) {
    addRecordStateIssue(
      context,
      ["validationStatus"],
      "Rejected results cannot store suggestion arrays."
    );
  }

  if (
    record.confidence !== null ||
    record.confidenceRationale !== null ||
    record.suggestedRoute !== null ||
    record.aiHumanReviewRequired !== null ||
    record.suggestedNextStep !== null
  ) {
    addRecordStateIssue(
      context,
      ["validationStatus"],
      "Rejected results cannot populate accepted suggestion fields."
    );
  }

  if (!record.enforcedHumanReviewRequired) {
    addRecordStateIssue(
      context,
      ["enforcedHumanReviewRequired"],
      "Rejected results must require staff review."
    );
  }

  if (record.failureReason === null) {
    addRecordStateIssue(context, ["failureReason"], "Rejected results require a failure reason.");
  }

  if (record.validationIssues.length === 0) {
    addRecordStateIssue(
      context,
      ["validationIssues"],
      "Rejected results require at least one validation issue."
    );
  }
}

function addRecordStateIssue(
  context: z.RefinementCtx,
  path: Array<string | number>,
  message: string
) {
  context.addIssue({
    code: "custom",
    path,
    message
  });
}
