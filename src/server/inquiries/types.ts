import type { DuplicateCandidateLookupInput } from "./duplicate-detection";
import type { CreateInquiryRepositoryInput, InquiryRecord } from "./schema";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord
} from "../status-audit/types";

export type {
  AttachmentReferenceInput,
  AttachmentReferenceRecord,
  CaptureToInboundMessageInput,
  InboundMessage,
  InboundMessageInput,
  InboundMessageChannel,
  InboundMessageSource
} from "./inbound-message";

export type {
  CaptureInquiryInput,
  CreateInquiryResult,
  CreateInquiryRepositoryInput,
  DuplicateCheckResult,
  InquiryCaptureSource,
  InquiryChannel,
  InquiryProcessingStatus,
  InquiryRecord,
  InquiryStatus,
  ParsedCaptureInquiryInput
} from "./schema";

export type {
  DuplicateCandidateLookupInput,
  DuplicateCheckStatus,
  DuplicateDisposition,
  DuplicateMatchType,
  DuplicateSenderKey
} from "./duplicate-detection";

export interface InquiryRepository {
  create(input: CreateInquiryRepositoryInput): Promise<InquiryRecord>;
  createWithEvents?(
    input: CreateInquiryRepositoryInput,
    buildEvents: (inquiry: InquiryRecord) => CreateInquiryEventRepositoryInput[]
  ): Promise<{ inquiry: InquiryRecord; events: InquiryEventRecord[] }>;
  findByChannelMessageId(channel: string, channelMessageId: string): Promise<InquiryRecord | null>;
  findById(inquiryId: string): Promise<InquiryRecord | null>;
  findDuplicateCandidate(input: DuplicateCandidateLookupInput): Promise<InquiryRecord | null>;
  updateStatus(inquiryId: string, status: InquiryRecord["status"]): Promise<InquiryRecord>;
  list(): Promise<InquiryRecord[]>;
  deleteById?(inquiryId: string): Promise<void>;
  clear?(): Promise<void>;
}
