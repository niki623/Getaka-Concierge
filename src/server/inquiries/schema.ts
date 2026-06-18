import { z } from "zod";
import {
  DUPLICATE_CANDIDATE_WINDOW_MS,
  DUPLICATE_SUSPECTED_REASON,
  duplicateCheckStatusSchema,
  duplicateDispositionSchema,
  duplicateMatchTypeSchema
} from "./duplicate-detection";
import {
  ORIGINAL_MESSAGE_MAX_LENGTH,
  OPTIONAL_TEXT_MAX_LENGTH,
  attachmentReferenceInputSchema,
  attachmentReferenceRecordSchema,
  inboundMessageChannelSchema,
  inboundMessageSourceSchema,
  inquiryCaptureSourceSchema,
  inquiryChannelSchema,
  type InboundMessageChannel,
  type InboundMessageSource,
  type InquiryCaptureSource,
  type InquiryChannel
} from "./inbound-message";

export const inquiryStatusSchema = z.enum([
  "New",
  "Needs Info",
  "Ready for Review",
  "Assigned",
  "In Progress",
  "Escalated",
  "Closed"
]);

export const inquiryProcessingStatusSchema = z.enum(["Pending"]);

export {
  duplicateCheckStatusSchema,
  duplicateDispositionSchema,
  duplicateMatchTypeSchema
};

export const duplicateCheckResultSchema = z.object({
  disposition: duplicateDispositionSchema,
  matchType: duplicateMatchTypeSchema,
  matchedInquiryId: z.string().min(1).nullable(),
  reason: z.literal(DUPLICATE_SUSPECTED_REASON).nullable(),
  checkedAt: z.date(),
  windowMs: z
    .number()
    .int()
    .min(0)
    .max(DUPLICATE_CANDIDATE_WINDOW_MS)
    .nullable()
});

const optionalTrimmedStringSchema = z
  .string()
  .trim()
  .max(OPTIONAL_TEXT_MAX_LENGTH)
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const optionalDateSchema = z
  .union([z.string(), z.date()])
  .optional()
  .transform((value, context) => {
    if (value === undefined) {
      return undefined;
    }

    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
      context.addIssue({
        code: "custom",
        message: "receivedAt must be a valid date."
      });
      return z.NEVER;
    }

    return date;
  });

const baseCaptureInquiryInputSchema = z.object({
  source: inquiryCaptureSourceSchema,
  channel: inquiryChannelSchema,
  channelMessageId: optionalTrimmedStringSchema,
  senderIdentifier: optionalTrimmedStringSchema,
  senderName: optionalTrimmedStringSchema,
  originalMessage: z.string().trim().min(1).max(ORIGINAL_MESSAGE_MAX_LENGTH),
  receivedAt: optionalDateSchema,
  attachmentReferences: z.array(attachmentReferenceInputSchema).max(10).optional(),
  businessConfigKey: z.string().trim().min(1).optional(),
  businessConfigVersion: z.string().trim().min(1).optional()
}).strict();

export const captureInquiryInputSchema = baseCaptureInquiryInputSchema.superRefine(
  validateSourceChannelPair
);

export const createInquiryRepositoryInputSchema = baseCaptureInquiryInputSchema
  .extend({
    source: inboundMessageSourceSchema,
    channel: inboundMessageChannelSchema,
    normalizedMessage: z.string().trim().min(1).max(ORIGINAL_MESSAGE_MAX_LENGTH),
    attachmentReferences: z.array(attachmentReferenceInputSchema).max(10),
    businessConfigVersionId: z.string().min(1),
    businessConfigKey: z.string().min(1),
    businessConfigVersion: z.string().min(1),
    receivedAt: z.date(),
    duplicateCheckStatus: duplicateCheckStatusSchema,
    duplicateMatchType: duplicateMatchTypeSchema.nullable(),
    duplicateMatchedInquiryId: z.string().min(1).nullable(),
    duplicateReason: z.literal(DUPLICATE_SUSPECTED_REASON).nullable(),
    duplicateCheckedAt: z.date(),
    duplicateWindowMs: z
      .number()
      .int()
      .min(0)
      .max(DUPLICATE_CANDIDATE_WINDOW_MS)
      .nullable()
  })
  .superRefine(validateSourceChannelPair);

export const inquiryRecordSchema = z.object({
  id: z.string().min(1),
  businessConfigVersionId: z.string().min(1),
  businessConfigKey: z.string().min(1),
  businessConfigVersion: z.string().min(1),
  source: inboundMessageSourceSchema,
  channel: inboundMessageChannelSchema,
  channelMessageId: z.string().nullable(),
  senderIdentifier: z.string().nullable(),
  senderName: z.string().nullable(),
  originalMessage: z.string().min(1),
  normalizedMessage: z.string().nullable(),
  receivedAt: z.date(),
  status: inquiryStatusSchema,
  processingStatus: inquiryProcessingStatusSchema,
  duplicateCheckStatus: duplicateCheckStatusSchema,
  duplicateMatchType: duplicateMatchTypeSchema.nullable(),
  duplicateMatchedInquiryId: z.string().nullable(),
  duplicateReason: z.literal(DUPLICATE_SUSPECTED_REASON).nullable(),
  duplicateCheckedAt: z.date().nullable(),
  duplicateWindowMs: z.number().int().min(0).nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  attachmentReferences: z.array(attachmentReferenceRecordSchema)
});

export const createInquiryResultSchema = z.object({
  inquiry: inquiryRecordSchema,
  duplicate: duplicateCheckResultSchema
});

export type InquiryStatus = z.infer<typeof inquiryStatusSchema>;
export type InquiryProcessingStatus = z.infer<typeof inquiryProcessingStatusSchema>;
export type { InquiryCaptureSource, InquiryChannel };
export type CaptureInquiryInput = z.input<typeof captureInquiryInputSchema>;
export type ParsedCaptureInquiryInput = z.output<typeof captureInquiryInputSchema>;
export type CreateInquiryRepositoryInput = z.infer<typeof createInquiryRepositoryInputSchema>;
export type InquiryRecord = z.infer<typeof inquiryRecordSchema>;
export type DuplicateCheckResult = z.infer<typeof duplicateCheckResultSchema>;
export type CreateInquiryResult = z.infer<typeof createInquiryResultSchema>;

function validateSourceChannelPair(
  input: {
    source: InboundMessageSource | InquiryCaptureSource;
    channel: InboundMessageChannel | InquiryChannel;
  },
  context: z.RefinementCtx
) {
  const requiredChannelBySource: Partial<Record<InboundMessageSource, InboundMessageChannel>> = {
    messenger_webhook: "messenger",
    viber_adapter: "viber",
    email_adapter: "email",
    website_form: "website_form",
    web_chat: "web_chat",
    phone_call_note: "phone_call_note"
  };
  const requiredChannel = requiredChannelBySource[input.source];

  if (requiredChannel && input.channel !== requiredChannel) {
    context.addIssue({
      code: "custom",
      path: ["channel"],
      message: `${input.source} source requires the ${requiredChannel} channel.`
    });
  }
}
