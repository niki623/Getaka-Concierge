import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  ListInquiryEventsFilter
} from "./schema";

export type {
  CreateInquiryEventRepositoryInput,
  DuplicateDetectedEventMetadata,
  DuplicateSuspectedEventMetadata,
  AiQualificationRejectedEventMetadata,
  AiQualificationValidatedEventMetadata,
  HoldCreatedEventMetadata,
  InquiryCreatedEventMetadata,
  InquiryEventActorType,
  InquiryEventRecord,
  InquiryEventType,
  ListInquiryEventsFilter,
  ManualQualificationSavedEventMetadata,
  MessageReceivedEventMetadata,
  QualificationAuditChange,
  RouteDecidedEventMetadata,
  StatusChangedEventMetadata
} from "./schema";

export type CreateInquiryScopedEventInput = Omit<
  CreateInquiryEventRepositoryInput,
  "inquiryId"
>;

export interface InquiryEventRepository {
  createMany(inputs: CreateInquiryEventRepositoryInput[]): Promise<InquiryEventRecord[]>;
  list(filter?: ListInquiryEventsFilter): Promise<InquiryEventRecord[]>;
  clear?(): Promise<void>;
}

export type InquiryEventRepositoryBackend = "memory" | "prisma";

export interface BackendTaggedInquiryEventRepository extends InquiryEventRepository {
  readonly backend: InquiryEventRepositoryBackend;
}
