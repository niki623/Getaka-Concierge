import { z } from "zod";

export const ORIGINAL_MESSAGE_MAX_LENGTH = 5000;
export const OPTIONAL_TEXT_MAX_LENGTH = 160;
export const ATTACHMENT_LABEL_MAX_LENGTH = 240;
export const ATTACHMENT_URL_MAX_LENGTH = 500;
export const ATTACHMENT_NOTES_MAX_LENGTH = 1000;
export const ATTACHMENT_REFERENCE_MAX_COUNT = 10;

export const inquiryCaptureSourceSchema = z.enum([
  "manual_entry",
  "simulated_sample",
  "messenger_webhook"
]);

export const inquiryChannelSchema = z.enum(["messenger", "demo"]);

export const inboundMessageSourceSchema = z.enum([
  ...inquiryCaptureSourceSchema.options,
  "viber_adapter",
  "email_adapter",
  "website_form",
  "web_chat",
  "phone_call_note"
]);

export const inboundMessageChannelSchema = z.enum([
  ...inquiryChannelSchema.options,
  "viber",
  "email",
  "website_form",
  "web_chat",
  "phone_call_note"
]);

export const attachmentReferenceTypeSchema = z.enum([
  "photo",
  "document",
  "screenshot",
  "form",
  "drawing",
  "site_detail",
  "equipment_list",
  "other"
]);

const optionalTrimmedStringSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const optionalAttachmentUrlSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().max(ATTACHMENT_URL_MAX_LENGTH).url().optional()
);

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

const requiredMessageSchema = z.string().trim().min(1).max(ORIGINAL_MESSAGE_MAX_LENGTH);

export const attachmentReferenceInputSchema = z
  .object({
    type: attachmentReferenceTypeSchema,
    label: optionalTrimmedStringSchema(ATTACHMENT_LABEL_MAX_LENGTH),
    externalUrl: optionalAttachmentUrlSchema,
    notes: optionalTrimmedStringSchema(ATTACHMENT_NOTES_MAX_LENGTH)
  })
  .strict();

export const attachmentReferenceRecordSchema = attachmentReferenceInputSchema.extend({
  id: z.string().min(1),
  inquiryId: z.string().min(1),
  contentProcessed: z.literal(false),
  createdAt: z.date()
});

export const inboundMessageSchema = z
  .object({
    source: inboundMessageSourceSchema,
    channel: inboundMessageChannelSchema,
    channelMessageId: optionalTrimmedStringSchema(OPTIONAL_TEXT_MAX_LENGTH),
    senderIdentifier: optionalTrimmedStringSchema(OPTIONAL_TEXT_MAX_LENGTH),
    senderName: optionalTrimmedStringSchema(OPTIONAL_TEXT_MAX_LENGTH),
    originalMessage: requiredMessageSchema,
    normalizedMessage: requiredMessageSchema,
    receivedAt: z.date(),
    attachmentReferences: z.array(attachmentReferenceInputSchema).max(ATTACHMENT_REFERENCE_MAX_COUNT),
    businessConfigKey: z.string().trim().min(1).optional(),
    businessConfigVersion: z.string().trim().min(1).optional()
  })
  .strict()
  .superRefine(validateSourceChannelPair)
  .superRefine(validateNormalizedMessage);

export const captureToInboundMessageInputSchema = z
  .object({
    source: inquiryCaptureSourceSchema,
    channel: inquiryChannelSchema,
    channelMessageId: optionalTrimmedStringSchema(OPTIONAL_TEXT_MAX_LENGTH),
    senderIdentifier: optionalTrimmedStringSchema(OPTIONAL_TEXT_MAX_LENGTH),
    senderName: optionalTrimmedStringSchema(OPTIONAL_TEXT_MAX_LENGTH),
    originalMessage: requiredMessageSchema,
    receivedAt: optionalDateSchema,
    attachmentReferences: z
      .array(attachmentReferenceInputSchema)
      .max(ATTACHMENT_REFERENCE_MAX_COUNT)
      .optional(),
    businessConfigKey: z.string().trim().min(1).optional(),
    businessConfigVersion: z.string().trim().min(1).optional()
  })
  .strict()
  .superRefine(validateSourceChannelPair);

export type InquiryCaptureSource = z.infer<typeof inquiryCaptureSourceSchema>;
export type InquiryChannel = z.infer<typeof inquiryChannelSchema>;
export type InboundMessageSource = z.infer<typeof inboundMessageSourceSchema>;
export type InboundMessageChannel = z.infer<typeof inboundMessageChannelSchema>;
export type AttachmentReferenceInput = z.infer<typeof attachmentReferenceInputSchema>;
export type AttachmentReferenceRecord = z.infer<typeof attachmentReferenceRecordSchema>;
export type InboundMessage = z.infer<typeof inboundMessageSchema>;
export type InboundMessageInput = z.input<typeof inboundMessageSchema>;
export type CaptureToInboundMessageInput = z.input<typeof captureToInboundMessageInputSchema>;

export function buildInboundMessageFromCaptureInput(input: CaptureToInboundMessageInput): InboundMessage {
  const parsedInput = captureToInboundMessageInputSchema.parse(input);
  const originalMessage = parsedInput.originalMessage;

  return inboundMessageSchema.parse({
    ...parsedInput,
    originalMessage,
    normalizedMessage: normalizeMessageText(originalMessage),
    receivedAt: parsedInput.receivedAt ?? new Date(),
    attachmentReferences: parsedInput.attachmentReferences ?? []
  });
}

export function normalizeMessageText(message: string) {
  return message.normalize("NFC").replace(/\r\n?/g, "\n").trim().replace(/\s+/g, " ");
}

function validateSourceChannelPair(
  input: { source: InboundMessageSource; channel: InboundMessageChannel },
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

function validateNormalizedMessage(
  input: { originalMessage: string; normalizedMessage: string },
  context: z.RefinementCtx
) {
  const expectedNormalizedMessage = normalizeMessageText(input.originalMessage);

  if (input.normalizedMessage !== expectedNormalizedMessage) {
    context.addIssue({
      code: "custom",
      path: ["normalizedMessage"],
      message: "normalizedMessage must match the deterministic normalization of originalMessage."
    });
  }
}
