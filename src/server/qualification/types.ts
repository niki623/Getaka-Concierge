import type {
  QualificationDraft,
  QualificationRecord,
  RouteResultRecord
} from "./schema";
import type { CreateInquiryEventRepositoryInput, InquiryEventRepository } from "../status-audit/types";
import type { InquiryRepository, InquiryStatus } from "../inquiries/types";

export type PersistQualificationInput = {
  inquiryId: string;
  businessConfigVersionId: string;
  businessConfigKey: string;
  businessConfigVersion: string;
  qualification: QualificationDraft["qualification"];
  routeResult: Omit<QualificationDraft["routeResult"], "defaultStatus">;
};

export type SavedQualificationSnapshot = {
  qualification: QualificationRecord;
  routeResult: RouteResultRecord;
};

export type SaveWithEventsOptions = {
  inquiryRepository: InquiryRepository;
  eventRepository: InquiryEventRepository;
  status: InquiryStatus;
  events: CreateInquiryEventRepositoryInput[];
  expectedInquiryStatus?: InquiryStatus;
  expectedQualificationUpdatedAt?: string;
  expectedCurrentRouteResultId?: string | null;
};

export class QualificationRepositoryConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationRepositoryConflictError";
  }
}

export interface QualificationRepository {
  findByInquiryId(inquiryId: string): Promise<SavedQualificationSnapshot | null>;
  listRouteResults(inquiryId: string): Promise<RouteResultRecord[]>;
  saveSnapshot(input: PersistQualificationInput): Promise<SavedQualificationSnapshot>;
  saveSnapshotWithEvents?(
    input: PersistQualificationInput,
    options: SaveWithEventsOptions
  ): Promise<SavedQualificationSnapshot>;
  deleteByInquiryId?(inquiryId: string): Promise<void>;
  clear?(): Promise<void>;
}
