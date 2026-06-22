import { z } from "zod";
import {
  DUPLICATE_CANDIDATE_WINDOW_MS,
  DUPLICATE_SUSPECTED_REASON,
  duplicateDispositionSchema,
  duplicateMatchTypeSchema
} from "../inquiries/duplicate-detection";
import {
  attachmentReferenceTypeSchema,
  inboundMessageChannelSchema,
  inboundMessageSourceSchema
} from "../inquiries/inbound-message";
import { inquiryProcessingStatusSchema, inquiryStatusSchema } from "../inquiries/schema";

export const inquiryEventTypeSchema = z.enum([
  "message_received",
  "inquiry_created",
  "duplicate_detected",
  "duplicate_suspected",
  "manual_qualification_saved",
  "route_decided",
  "hold_created",
  "status_changed",
  "ai_qualification_validated",
  "ai_qualification_rejected"
]);

export const inquiryEventActorTypeSchema = z.enum(["staff", "system", "channel"]);

const isoDateTimeStringSchema = z.string().datetime({ offset: true });
const metadataMatchSignalSchema = z.enum([
  "channel",
  "channel_message_id",
  "sender_identity",
  "normalized_message_hash",
  "received_at_window"
]);
const qualificationAssignmentModeSchema = z.enum([
  "manual",
  "rule_based",
  "staff_confirmed"
]);
const routeDecisionSchema = z.enum(["routed", "held"]);
const optionalBoundedNoteSchema = z.string().trim().max(500).optional();
const boundedAuditTextSchema = z.string().trim().min(1).max(500);
const boundedAuditKeySchema = z.string().trim().min(1).max(160);
const optionalBoundedAuditKeySchema = boundedAuditKeySchema.nullable().optional();
const routingPolicyProofMetadataSchema = z.object({
  policyEventKey: boundedAuditKeySchema.optional(),
  sourceAiResultId: boundedAuditKeySchema.optional(),
  aiPrimaryCategoryKey: optionalBoundedAuditKeySchema,
  aiSuggestedRouteTargetKey: optionalBoundedAuditKeySchema,
  policyRouteTargetKey: optionalBoundedAuditKeySchema,
  policyDecision: z.enum(["routed", "held", "no_change"]).optional(),
  policyOutcome: boundedAuditKeySchema.optional(),
  policyConfidence: z.number().min(0).max(1).nullable().optional(),
  aiConfidence: z.number().min(0).max(1).nullable().optional(),
  autoRouteThreshold: z.number().min(0).max(1).optional(),
  blockingReasons: z.array(boundedAuditKeySchema).optional(),
  riskFlagKeys: z.array(boundedAuditKeySchema).optional(),
  reviewReasonKeys: z.array(boundedAuditKeySchema).optional(),
  requiredFieldOutcome: z.enum(["complete", "missing", "not_evaluated"]).optional(),
  blockingRiskOutcome: z.enum(["clear", "blocked", "not_evaluated"]).optional(),
  canonicalStateChanged: z.boolean().optional(),
  configVersion: boundedAuditKeySchema.optional(),
  secondaryReasons: z.array(boundedAuditKeySchema).optional()
});
const aiQualificationValidationIssueSchema = z
  .object({
    path: boundedAuditKeySchema,
    message: boundedAuditKeySchema
  })
  .strict();

export const qualificationAuditChangeSchema = z
  .object({
    field: z.string().trim().min(1),
    fieldKey: z.string().trim().min(1).optional(),
    previousValue: z.unknown(),
    newValue: z.unknown()
  })
  .strict();

const qualificationEventMetadataBaseSchema = z.object({
  businessConfigVersionId: z.string().min(1),
  businessConfigKey: z.string().min(1),
  businessConfigVersion: z.string().min(1),
  actorType: inquiryEventActorTypeSchema,
  actorId: z.string().min(1).nullable(),
  actorLabel: z.string().min(1).optional(),
  occurredAt: isoDateTimeStringSchema,
  note: optionalBoundedNoteSchema
});

export const messageReceivedEventMetadataSchema = z
  .object({
    channel: inboundMessageChannelSchema,
    channelMessageId: z.string().min(1).nullable(),
    senderIdentifierPresent: z.boolean(),
    senderNamePresent: z.boolean(),
    receivedAt: isoDateTimeStringSchema,
    normalizedMessageHash: z.string().regex(/^[a-f0-9]{64}$/),
    attachmentReferenceCount: z.number().int().min(0),
    attachmentReferenceTypes: z.array(attachmentReferenceTypeSchema)
  })
  .strict()
  .superRefine((metadata, context) => {
    if (metadata.attachmentReferenceCount !== metadata.attachmentReferenceTypes.length) {
      context.addIssue({
        code: "custom",
        path: ["attachmentReferenceCount"],
        message: "attachmentReferenceCount must match attachmentReferenceTypes length."
      });
    }
  });

export const inquiryCreatedEventMetadataSchema = z
  .object({
    inquiryId: z.string().min(1),
    status: inquiryStatusSchema,
    processingStatus: inquiryProcessingStatusSchema,
    businessConfigVersionId: z.string().min(1),
    businessConfigKey: z.string().min(1),
    businessConfigVersion: z.string().min(1),
    source: inboundMessageSourceSchema,
    channel: inboundMessageChannelSchema
  })
  .strict();

export const duplicateDetectedEventMetadataSchema = z
  .object({
    disposition: z.literal("existing_returned"),
    matchType: z.literal("channel_message_id"),
    matchedInquiryId: z.string().min(1),
    channel: inboundMessageChannelSchema,
    channelMessageId: z.string().min(1),
    matchedOn: z.array(metadataMatchSignalSchema).min(1),
    checkedAt: isoDateTimeStringSchema,
    actorType: inquiryEventActorTypeSchema
  })
  .strict()
  .superRefine((metadata, context) => {
    requireMatchedSignals(metadata.matchedOn, ["channel", "channel_message_id"], context);
  });

export const duplicateSuspectedEventMetadataSchema = z
  .object({
    disposition: z.literal("duplicate_candidate_created"),
    matchType: z.literal("sender_normalized_message_window"),
    candidateInquiryId: z.string().min(1),
    matchedInquiryId: z.string().min(1),
    reason: z.literal(DUPLICATE_SUSPECTED_REASON),
    windowMs: z.number().int().min(0).max(DUPLICATE_CANDIDATE_WINDOW_MS),
    channel: inboundMessageChannelSchema,
    matchedOn: z.array(metadataMatchSignalSchema).min(1),
    checkedAt: isoDateTimeStringSchema,
    actorType: inquiryEventActorTypeSchema
  })
  .strict()
  .superRefine((metadata, context) => {
    requireMatchedSignals(
      metadata.matchedOn,
      ["channel", "sender_identity", "normalized_message_hash", "received_at_window"],
      context
    );
  });

export const manualQualificationSavedEventMetadataSchema =
  qualificationEventMetadataBaseSchema
    .extend({
      changes: z.array(qualificationAuditChangeSchema).min(1)
    })
    .strict();

export const routeDecidedEventMetadataSchema = qualificationEventMetadataBaseSchema
  .merge(routingPolicyProofMetadataSchema)
  .extend({
    previousDecision: routeDecisionSchema.nullable(),
    decision: routeDecisionSchema,
    routeTargetKey: z.string().min(1).nullable(),
    ownerId: z.string().min(1).nullable(),
    workflowKey: z.string().min(1).nullable(),
    assignmentMode: qualificationAssignmentModeSchema,
    holdReasonKey: z.string().min(1).nullable(),
    reason: z.string().min(1),
    missingFieldKeys: z.array(z.string().min(1))
  })
  .strict();

export const holdCreatedEventMetadataSchema = qualificationEventMetadataBaseSchema
  .merge(routingPolicyProofMetadataSchema)
  .extend({
    previousHoldReasonKey: z.string().min(1).nullable(),
    holdReasonKey: z.string().min(1),
    reason: z.string().min(1),
    missingFieldKeys: z.array(z.string().min(1)),
    assignmentMode: qualificationAssignmentModeSchema
  })
  .strict();

export const statusChangedEventMetadataSchema = qualificationEventMetadataBaseSchema
  .merge(routingPolicyProofMetadataSchema)
  .extend({
    fromStatus: inquiryStatusSchema,
    toStatus: inquiryStatusSchema,
    reason: z.string().min(1).optional(),
    accepted: z.boolean()
  })
  .strict();

const aiQualificationEventMetadataBaseSchema = z
  .object({
    inquiryId: z.string().min(1),
    source: boundedAuditKeySchema,
    actorType: inquiryEventActorTypeSchema,
    actorId: z.string().min(1).nullable(),
    actorLabel: z.string().min(1).optional(),
    businessConfigVersionId: z.string().min(1),
    businessConfigKey: z.string().min(1),
    businessConfigVersion: z.string().min(1),
    contractVersion: z.string().min(1),
    occurredAt: isoDateTimeStringSchema,
    createdAt: isoDateTimeStringSchema
  })
  .strict();

const aiGuidanceEventMetadataSchema = z.object({
  sourceAiResultId: z.string().min(1).optional(),
  guidanceResultId: z.string().min(1).optional(),
  suggestedNextStepKind: boundedAuditKeySchema.optional(),
  appliedGuidanceKeys: z.array(boundedAuditKeySchema).optional(),
  missingFieldKeys: z.array(boundedAuditKeySchema).optional(),
  missingFieldLabels: z.array(boundedAuditTextSchema).optional(),
  safetyDisposition: boundedAuditKeySchema.optional(),
  unsafeCommitmentCategoriesAvoided: z.array(boundedAuditTextSchema).optional(),
  outcome: z.enum(["accepted", "rejected", "failed"]).optional(),
  staleCurrentDecision: z.enum(["unchanged", "stale"]).optional()
});

export const aiQualificationValidatedEventMetadataSchema =
  aiQualificationEventMetadataBaseSchema
    .merge(aiGuidanceEventMetadataSchema)
    .extend({
      aiQualificationResultId: z.string().min(1),
      primaryCategoryKey: boundedAuditKeySchema,
      secondaryTagKeys: z.array(boundedAuditKeySchema),
      confidence: z.number().min(0).max(1),
      missingFieldKeys: z.array(boundedAuditKeySchema),
      isComplete: z.boolean(),
      followUpReady: z.boolean(),
      commitmentReady: z.boolean(),
      riskFlagKeys: z.array(boundedAuditKeySchema),
      suggestedRouteTargetKey: boundedAuditKeySchema.nullable(),
      aiHumanReviewRequired: z.boolean(),
      enforcedHumanReviewRequired: z.boolean(),
      rationaleSummary: boundedAuditTextSchema
    })
    .strict();

export const aiQualificationRejectedEventMetadataSchema =
  aiQualificationEventMetadataBaseSchema
    .merge(aiGuidanceEventMetadataSchema)
    .extend({
      aiQualificationResultId: z.string().min(1),
      validationStatus: z.literal("rejected"),
      failureReason: boundedAuditKeySchema,
      issueSummaries: z.array(aiQualificationValidationIssueSchema).min(1),
      staffReviewStatusSelected: inquiryStatusSchema
    })
    .strict();

const metadataSchemaByEventType = {
  message_received: messageReceivedEventMetadataSchema,
  inquiry_created: inquiryCreatedEventMetadataSchema,
  duplicate_detected: duplicateDetectedEventMetadataSchema,
  duplicate_suspected: duplicateSuspectedEventMetadataSchema,
  manual_qualification_saved: manualQualificationSavedEventMetadataSchema,
  route_decided: routeDecidedEventMetadataSchema,
  hold_created: holdCreatedEventMetadataSchema,
  status_changed: statusChangedEventMetadataSchema,
  ai_qualification_validated: aiQualificationValidatedEventMetadataSchema,
  ai_qualification_rejected: aiQualificationRejectedEventMetadataSchema
} satisfies Record<z.infer<typeof inquiryEventTypeSchema>, z.ZodType>;

const inquiryEventBaseSchema = z.object({
  id: z.string().min(1),
  inquiryId: z.string().min(1).nullable(),
  eventType: inquiryEventTypeSchema,
  source: inboundMessageSourceSchema,
  actorType: inquiryEventActorTypeSchema,
  actorId: z.string().min(1).nullable(),
  businessConfigVersionId: z.string().min(1).nullable(),
  businessConfigKey: z.string().min(1).nullable(),
  businessConfigVersion: z.string().min(1).nullable(),
  metadata: z.record(z.string(), z.unknown()),
  occurredAt: z.date(),
  createdAt: z.date()
});

export const inquiryEventRecordSchema = inquiryEventBaseSchema.superRefine((event, context) => {
  validateEventMetadata(event, context);
});

export const createInquiryEventRepositoryInputSchema = inquiryEventBaseSchema
  .omit({
    id: true,
    createdAt: true
  })
  .extend({
    createdAt: z.date().optional()
  })
  .superRefine((event, context) => {
    validateEventMetadata(event, context);
  });

export const listInquiryEventsFilterSchema = z.object({
  inquiryId: z.string().min(1).nullable().optional(),
  eventType: inquiryEventTypeSchema.optional(),
  source: inboundMessageSourceSchema.optional(),
  businessConfigKey: z.string().min(1).optional(),
  businessConfigVersion: z.string().min(1).optional()
});

export type InquiryEventType = z.infer<typeof inquiryEventTypeSchema>;
export type InquiryEventActorType = z.infer<typeof inquiryEventActorTypeSchema>;
export type MessageReceivedEventMetadata = z.infer<typeof messageReceivedEventMetadataSchema>;
export type InquiryCreatedEventMetadata = z.infer<typeof inquiryCreatedEventMetadataSchema>;
export type DuplicateDetectedEventMetadata = z.infer<
  typeof duplicateDetectedEventMetadataSchema
>;
export type DuplicateSuspectedEventMetadata = z.infer<
  typeof duplicateSuspectedEventMetadataSchema
>;
export type QualificationAuditChange = z.infer<typeof qualificationAuditChangeSchema>;
export type ManualQualificationSavedEventMetadata = z.infer<
  typeof manualQualificationSavedEventMetadataSchema
>;
export type RouteDecidedEventMetadata = z.infer<typeof routeDecidedEventMetadataSchema>;
export type HoldCreatedEventMetadata = z.infer<typeof holdCreatedEventMetadataSchema>;
export type StatusChangedEventMetadata = z.infer<typeof statusChangedEventMetadataSchema>;
export type AiQualificationValidatedEventMetadata = z.infer<
  typeof aiQualificationValidatedEventMetadataSchema
>;
export type AiQualificationRejectedEventMetadata = z.infer<
  typeof aiQualificationRejectedEventMetadataSchema
>;
export type InquiryEventRecord = z.infer<typeof inquiryEventRecordSchema>;
export type CreateInquiryEventRepositoryInput = z.infer<
  typeof createInquiryEventRepositoryInputSchema
>;
export type ListInquiryEventsFilter = z.infer<typeof listInquiryEventsFilterSchema>;

function validateEventMetadata(
  event: {
    eventType: z.infer<typeof inquiryEventTypeSchema>;
    inquiryId?: string | null;
    businessConfigVersionId?: string | null;
    businessConfigKey?: string | null;
    businessConfigVersion?: string | null;
    metadata: Record<string, unknown>;
  },
  context: z.RefinementCtx
) {
  const metadataResult = metadataSchemaByEventType[event.eventType].safeParse(event.metadata);

  if (!metadataResult.success) {
    context.addIssue({
      code: "custom",
      path: ["metadata"],
      message: `Invalid metadata for ${event.eventType}.`
    });
  }

  const disposition = "disposition" in event.metadata ? event.metadata.disposition : undefined;
  if (disposition !== undefined && !duplicateDispositionSchema.safeParse(disposition).success) {
    context.addIssue({
      code: "custom",
      path: ["metadata", "disposition"],
      message: "Invalid duplicate disposition."
    });
  }

  const matchType = "matchType" in event.metadata ? event.metadata.matchType : undefined;
  if (matchType !== undefined && !duplicateMatchTypeSchema.safeParse(matchType).success) {
    context.addIssue({
      code: "custom",
      path: ["metadata", "matchType"],
      message: "Invalid duplicate match type."
    });
  }

  if (event.eventType !== "message_received") {
    if (!event.inquiryId) {
      context.addIssue({
        code: "custom",
        path: ["inquiryId"],
        message: `${event.eventType} events require an inquiryId.`
      });
    }

    for (const field of [
      "businessConfigVersionId",
      "businessConfigKey",
      "businessConfigVersion"
    ] as const) {
      if (!event[field]) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: `${event.eventType} events require ${field}.`
        });
      }
    }
  }

  if (
    event.eventType === "inquiry_created" &&
    event.inquiryId &&
    event.metadata.inquiryId !== event.inquiryId
  ) {
    context.addIssue({
      code: "custom",
      path: ["metadata", "inquiryId"],
      message: "inquiry_created metadata inquiryId must match the event inquiryId."
    });
  }

  if (
    event.eventType === "duplicate_suspected" &&
    event.inquiryId &&
    event.metadata.candidateInquiryId !== event.inquiryId
  ) {
    context.addIssue({
      code: "custom",
      path: ["metadata", "candidateInquiryId"],
      message: "duplicate_suspected candidateInquiryId must match the event inquiryId."
    });
  }
}

function requireMatchedSignals(
  matchedOn: Array<z.infer<typeof metadataMatchSignalSchema>>,
  requiredSignals: Array<z.infer<typeof metadataMatchSignalSchema>>,
  context: z.RefinementCtx
) {
  const missingSignal = requiredSignals.find((signal) => !matchedOn.includes(signal));

  if (missingSignal) {
    context.addIssue({
      code: "custom",
      path: ["matchedOn"],
      message: `matchedOn must include ${missingSignal}.`
    });
  }
}
