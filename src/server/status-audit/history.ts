import { getInquiryEventRepository } from "./repository";
import { getInquiryRepository } from "../inquiries/repository";
import type { InquiryRepository } from "../inquiries/types";
import type {
  AiQualificationRejectedEventMetadata,
  AiQualificationValidatedEventMetadata,
  HoldCreatedEventMetadata,
  InquiryEventRecord,
  InquiryEventRepository,
  InquiryEventType,
  ManualQualificationSavedEventMetadata,
  RouteDecidedEventMetadata,
  StatusChangedEventMetadata
} from "./types";

export type InquiryEventSummaryRecord = Record<string, string>;

export type InquiryEventSummaryValue =
  | string
  | number
  | boolean
  | null
  | string[]
  | InquiryEventSummaryRecord[];

export type InquiryEventHistoryItem = {
  id: string;
  eventType: InquiryEventType;
  eventKey: string;
  source: InquiryEventRecord["source"];
  occurredAt: string;
  actorType: InquiryEventRecord["actorType"];
  actorId: string | null;
  businessConfigVersionId: string | null;
  businessConfigKey: string | null;
  businessConfigVersion: string | null;
  summary: Record<string, InquiryEventSummaryValue>;
};

export type InquiryEventHistoryDependencies = {
  inquiryRepository?: InquiryRepository;
  eventRepository?: InquiryEventRepository;
};

let testDependencies: InquiryEventHistoryDependencies | null = null;

export class InquiryEventHistoryNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InquiryEventHistoryNotFoundError";
  }
}

export async function getInquiryEventHistoryForInquiry(
  inquiryId: string,
  dependencies: InquiryEventHistoryDependencies = {}
) {
  const inquiryRepository =
    dependencies.inquiryRepository ??
    testDependencies?.inquiryRepository ??
    getInquiryRepository();
  const inquiry = await inquiryRepository.findById(inquiryId);

  if (!inquiry) {
    throw new InquiryEventHistoryNotFoundError("Inquiry not found.");
  }

  return listInquiryEventHistory(inquiryId, dependencies);
}

export async function listInquiryEventHistory(
  inquiryId: string,
  dependencies: InquiryEventHistoryDependencies = {}
): Promise<InquiryEventHistoryItem[]> {
  const eventRepository =
    dependencies.eventRepository ??
    testDependencies?.eventRepository ??
    getInquiryEventRepository();
  const events = (await eventRepository.list({ inquiryId })).filter(
    (event) => event.inquiryId === inquiryId
  );

  return events.flatMap((event) => {
    const historyItem = summarizeInquiryEvent(event);

    return historyItem ? [historyItem] : [];
  });
}

export function setInquiryEventHistoryDependenciesForTests(
  dependencies: InquiryEventHistoryDependencies
) {
  testDependencies = dependencies;
}

export function resetInquiryEventHistoryDependenciesForTests() {
  testDependencies = null;
}

function summarizeInquiryEvent(event: InquiryEventRecord): InquiryEventHistoryItem | null {
  switch (event.eventType) {
    case "ai_qualification_validated":
      return buildHistoryItem(event, {
        eventKey: "qualification_completed",
        summary: buildAiQualificationValidatedSummary(
          event.metadata as AiQualificationValidatedEventMetadata
        )
      });
    case "ai_qualification_rejected":
      return buildHistoryItem(event, {
        eventKey: "qualification_rejected",
        summary: buildAiQualificationRejectedSummary(
          event.metadata as AiQualificationRejectedEventMetadata
        )
      });
    case "route_decided":
      return buildHistoryItem(event, {
        eventKey: "route_decided",
        summary: buildRouteDecidedSummary(event.metadata as RouteDecidedEventMetadata)
      });
    case "hold_created":
      return buildHistoryItem(event, {
        eventKey: "hold_created",
        summary: buildHoldCreatedSummary(event.metadata as HoldCreatedEventMetadata)
      });
    case "status_changed":
      return buildHistoryItem(event, {
        eventKey: "status_changed",
        summary: buildStatusChangedSummary(event.metadata as StatusChangedEventMetadata)
      });
    case "manual_qualification_saved":
      return buildHistoryItem(event, {
        eventKey: "manual_qualification_saved",
        summary: buildManualQualificationSavedSummary(
          event.metadata as ManualQualificationSavedEventMetadata
        )
      });
    case "message_received":
    case "inquiry_created":
    case "duplicate_detected":
    case "duplicate_suspected":
      return null;
  }
}

function buildHistoryItem(
  event: InquiryEventRecord,
  input: {
    eventKey: string;
    summary: Record<string, InquiryEventSummaryValue>;
  }
): InquiryEventHistoryItem {
  return {
    id: event.id,
    eventType: event.eventType,
    eventKey: input.eventKey,
    source: event.source,
    occurredAt: event.occurredAt.toISOString(),
    actorType: event.actorType,
    actorId: event.actorId,
    businessConfigVersionId: event.businessConfigVersionId,
    businessConfigKey: event.businessConfigKey,
    businessConfigVersion: event.businessConfigVersion,
    summary: input.summary
  };
}

function buildAiQualificationValidatedSummary(
  metadata: AiQualificationValidatedEventMetadata
) {
  return compactSummary({
    aiQualificationResultId: metadata.aiQualificationResultId,
    primaryCategoryKey: metadata.primaryCategoryKey,
    confidence: metadata.confidence,
    missingFieldKeys: metadata.missingFieldKeys,
    isComplete: metadata.isComplete,
    followUpReady: metadata.followUpReady,
    commitmentReady: metadata.commitmentReady,
    riskFlagKeys: metadata.riskFlagKeys,
    suggestedRouteTargetKey: metadata.suggestedRouteTargetKey,
    aiHumanReviewRequired: metadata.aiHumanReviewRequired,
    enforcedHumanReviewRequired: metadata.enforcedHumanReviewRequired
  });
}

function buildAiQualificationRejectedSummary(
  metadata: AiQualificationRejectedEventMetadata
) {
  return compactSummary({
    aiQualificationResultId: metadata.aiQualificationResultId ?? null,
    failureReason: metadata.failureReason,
    staffReviewStatusSelected: metadata.staffReviewStatusSelected,
    issueSummaries: metadata.issueSummaries.map((issue) => ({
      path: issue.path,
      message: issue.message
    }))
  });
}

function buildRouteDecidedSummary(metadata: RouteDecidedEventMetadata) {
  return compactSummary({
    decision: metadata.decision,
    routeTargetKey: metadata.routeTargetKey,
    assignmentMode: metadata.assignmentMode,
    reason: metadata.reason,
    sourceAiResultId: metadata.sourceAiResultId ?? null,
    policyOutcome: metadata.policyOutcome ?? null,
    policyConfidence: metadata.policyConfidence ?? null,
    aiConfidence: metadata.aiConfidence ?? null,
    policyDecision: metadata.policyDecision ?? null,
    policyRouteTargetKey: metadata.policyRouteTargetKey ?? null,
    aiSuggestedRouteTargetKey: metadata.aiSuggestedRouteTargetKey ?? null,
    autoRouteThreshold: metadata.autoRouteThreshold,
    holdReasonKey: metadata.holdReasonKey,
    missingFieldKeys: metadata.missingFieldKeys,
    blockingReasons: metadata.blockingReasons,
    riskFlagKeys: metadata.riskFlagKeys,
    reviewReasonKeys: metadata.reviewReasonKeys,
    requiredFieldOutcome: metadata.requiredFieldOutcome,
    blockingRiskOutcome: metadata.blockingRiskOutcome
  });
}

function buildHoldCreatedSummary(metadata: HoldCreatedEventMetadata) {
  return compactSummary({
    holdReasonKey: metadata.holdReasonKey,
    reason: metadata.reason,
    missingFieldKeys: metadata.missingFieldKeys,
    assignmentMode: metadata.assignmentMode,
    sourceAiResultId: metadata.sourceAiResultId ?? null,
    policyOutcome: metadata.policyOutcome ?? null,
    requiredFieldOutcome: metadata.requiredFieldOutcome,
    blockingRiskOutcome: metadata.blockingRiskOutcome
  });
}

function buildStatusChangedSummary(metadata: StatusChangedEventMetadata) {
  return compactSummary({
    fromStatus: metadata.fromStatus,
    toStatus: metadata.toStatus,
    reason: metadata.reason,
    accepted: metadata.accepted
  });
}

function buildManualQualificationSavedSummary(
  metadata: ManualQualificationSavedEventMetadata
) {
  return compactSummary({
    changes: metadata.changes.map((change) =>
      compactStringRecord({
        field: change.field,
        fieldKey: change.fieldKey,
        valueChanged: String(!isSameUnknownValue(change.previousValue, change.newValue)),
        oldValuePresent: String(isPresentValue(change.previousValue)),
        nextValuePresent: String(isPresentValue(change.newValue))
      })
    )
  });
}

function compactSummary(
  input: Record<string, InquiryEventSummaryValue | undefined>
): Record<string, InquiryEventSummaryValue> {
  return Object.fromEntries(
    Object.entries(input).filter((entry): entry is [string, InquiryEventSummaryValue] => {
      const [, value] = entry;

      return value !== undefined;
    })
  );
}

function compactStringRecord(input: Record<string, string | undefined>) {
  return Object.fromEntries(
    Object.entries(input).filter((entry): entry is [string, string] => {
      const [, value] = entry;

      return value !== undefined;
    })
  );
}

function isPresentValue(value: unknown) {
  return value !== null && value !== undefined;
}

function isSameUnknownValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}
