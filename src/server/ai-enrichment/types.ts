import type { PrismaClient } from "@prisma/client";
import type { InquiryRepository, InquiryStatus } from "../inquiries/types";
import type { CreateInquiryEventRepositoryInput, InquiryEventRepository } from "../status-audit/types";
import type {
  AiQualificationCandidateSource,
  AiQualificationContractVersion,
  AiQualificationFailureReason,
  AiQualificationFieldSuggestion,
  AiQualificationResultRecord,
  AiQualificationRiskFlag,
  AiQualificationValidationStatus,
  AiQualificationValidationIssue,
  AiSuggestedNextStep,
  AiSuggestedRoute
} from "./schema";

export type PersistAiQualificationResultInput = {
  id?: string;
  inquiryId: string;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  contractVersion: AiQualificationContractVersion;
  validationStatus: AiQualificationValidationStatus;
  primaryCategoryKey: string | null;
  secondaryTagKeys: string[];
  extractedFields: AiQualificationFieldSuggestion[];
  missingFieldKeys: string[];
  confidence: number | null;
  confidenceRationale: string | null;
  riskFlags: AiQualificationRiskFlag[];
  suggestedRoute: AiSuggestedRoute | null;
  aiHumanReviewRequired: boolean | null;
  enforcedHumanReviewRequired: boolean;
  suggestedNextStep: AiSuggestedNextStep | null;
  failureReason: AiQualificationFailureReason | null;
  validationIssues: AiQualificationValidationIssue[];
  reviewReasonKeys: string[];
  candidateSource: AiQualificationCandidateSource;
  actorType: CreateInquiryEventRepositoryInput["actorType"];
  actorId: string | null;
  actorLabel: string | null;
};

export type SaveAiQualificationWithEventsOptions = {
  inquiryRepository: InquiryRepository;
  eventRepository: InquiryEventRepository;
  status?: InquiryStatus;
  events: CreateInquiryEventRepositoryInput[];
  expectedCurrentResultId?: string;
};

export class AiQualificationExpectedCurrentMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiQualificationExpectedCurrentMismatchError";
  }
}

export interface AiQualificationRepository {
  findCurrentByInquiryId(inquiryId: string): Promise<AiQualificationResultRecord | null>;
  listByInquiryId(inquiryId: string): Promise<AiQualificationResultRecord[]>;
  saveResult(input: PersistAiQualificationResultInput): Promise<AiQualificationResultRecord>;
  saveResultWithEvents?(
    input: PersistAiQualificationResultInput,
    options: SaveAiQualificationWithEventsOptions
  ): Promise<AiQualificationResultRecord>;
  deleteByInquiryId?(inquiryId: string): Promise<void>;
  clear?(): Promise<void>;
}

export type AiQualificationRepositoryBackend = "memory" | "prisma";

export interface BackendTaggedAiQualificationRepository extends AiQualificationRepository {
  readonly backend: AiQualificationRepositoryBackend;
}

export type AiQualificationPrismaClient = PrismaClient;
