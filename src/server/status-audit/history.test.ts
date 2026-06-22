import { describe, expect, it } from "vitest";
import { InMemoryInquiryEventRepository } from "./repository";
import type { CreateInquiryEventRepositoryInput, InquiryEventRepository } from "./types";
import { listInquiryEventHistory } from "./history";

describe("inquiry event history summaries", () => {
  it("maps durable AI, route, hold, and status events into compact history items", async () => {
    const eventRepository = new InMemoryInquiryEventRepository();
    await eventRepository.createMany([
      aiQualificationValidatedEvent({
        actorType: "staff",
        actorId: "row-actor",
        businessConfigVersionId: "row-config-version-id",
        metadataOverrides: {
          actorType: "system",
          actorId: "metadata-actor",
          businessConfigVersionId: "metadata-config-version-id"
        }
      }),
      routeDecidedEvent(),
      holdCreatedEvent(),
      statusChangedEvent()
    ]);

    const history = await listInquiryEventHistory("inquiry-1", { eventRepository });

    expect(history.map((event) => event.eventKey)).toEqual([
      "qualification_completed",
      "route_decided",
      "hold_created",
      "status_changed"
    ]);
    expect(history[0]).toMatchObject({
      eventType: "ai_qualification_validated",
      eventKey: "qualification_completed",
      source: "manual_entry",
      actorType: "staff",
      actorId: "row-actor",
      businessConfigVersionId: "row-config-version-id",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      occurredAt: "2026-06-22T00:00:00.000Z",
      summary: {
        aiQualificationResultId: "ai-result-1",
        primaryCategoryKey: "service_job_request",
        confidence: 0.91,
        missingFieldKeys: ["site_or_location"],
        isComplete: false,
        followUpReady: true,
        commitmentReady: false,
        riskFlagKeys: ["needs_staff_review"],
        suggestedRouteTargetKey: "service_operations",
        aiHumanReviewRequired: false,
        enforcedHumanReviewRequired: false
      }
    });
    expect(history[0].summary).not.toHaveProperty("sourceAiResultId");
    expect(history[1].summary).toMatchObject({
      decision: "routed",
      routeTargetKey: "service_operations",
      assignmentMode: "rule_based",
      sourceAiResultId: "ai-result-1",
      policyOutcome: "auto_routed",
      policyConfidence: 0.91,
      aiConfidence: 0.91,
      policyDecision: "routed",
      policyRouteTargetKey: "service_operations",
      aiSuggestedRouteTargetKey: "service_operations"
    });
    expect(history[2].summary).toMatchObject({
      holdReasonKey: "missing_required_fields",
      reason: "routing_policy:missing_required_fields",
      missingFieldKeys: ["site_or_location"],
      assignmentMode: "rule_based",
      sourceAiResultId: "ai-result-1",
      policyOutcome: "held_for_review",
      requiredFieldOutcome: "missing",
      blockingRiskOutcome: "clear"
    });
    expect(JSON.stringify(history)).not.toContain("metadata");
    expect(JSON.stringify(history)).not.toContain("metadata-actor");
    expect(JSON.stringify(history)).not.toContain("metadata-config-version-id");
  });

  it("keeps the accepted qualification naming bridge out of stored event types", async () => {
    const eventRepository = new InMemoryInquiryEventRepository();
    await eventRepository.createMany([
      aiQualificationValidatedEvent(),
      aiQualificationRejectedEvent()
    ]);
    const storedEvents = await eventRepository.list({ inquiryId: "inquiry-1" });
    const history = await listInquiryEventHistory("inquiry-1", { eventRepository });

    expect(storedEvents.map((event) => event.eventType as string)).not.toContain(
      "qualification_completed"
    );
    expect(history.map((event) => event.eventKey)).toEqual([
      "qualification_completed",
      "qualification_rejected"
    ]);
    expect(history[1]).toMatchObject({
      eventType: "ai_qualification_rejected",
      eventKey: "qualification_rejected",
      summary: {
        aiQualificationResultId: "ai-result-rejected",
        failureReason: "unknown_config_key",
        staffReviewStatusSelected: "Ready for Review",
        issueSummaries: [
          {
            path: "primaryCategoryKey",
            message: "Unknown configured key: repair_request."
          }
        ]
      }
    });
  });

  it("defensively excludes events whose top-level inquiry id does not match", async () => {
    const eventRepository = new InMemoryInquiryEventRepository();
    await eventRepository.createMany([
      aiQualificationValidatedEvent(),
      aiQualificationValidatedEvent({
        inquiryId: "inquiry-2",
        metadataOverrides: {
          inquiryId: "inquiry-2",
          aiQualificationResultId: "ai-result-2"
        }
      })
    ]);
    const leakyRepository: InquiryEventRepository = {
      createMany: (inputs) => eventRepository.createMany(inputs),
      list: () => eventRepository.list()
    };

    const history = await listInquiryEventHistory("inquiry-1", {
      eventRepository: leakyRepository
    });

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      eventType: "ai_qualification_validated",
      summary: {
        aiQualificationResultId: "ai-result-1"
      }
    });
  });

  it("omits unhandled foundational events and redacts manual qualification raw values", async () => {
    const eventRepository = new InMemoryInquiryEventRepository();
    await eventRepository.createMany([
      messageReceivedEvent(),
      manualQualificationSavedEvent()
    ]);

    const history = await listInquiryEventHistory("inquiry-1", { eventRepository });
    const serialized = JSON.stringify(history);

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      eventType: "manual_qualification_saved",
      eventKey: "manual_qualification_saved",
      summary: {
        changes: [
          {
            field: "primaryCategoryKey",
            valueChanged: "true",
            oldValuePresent: "false",
            nextValuePresent: "true"
          },
          {
            field: "field",
            fieldKey: "contact_details",
            valueChanged: "true",
            oldValuePresent: "true",
            nextValuePresent: "true"
          }
        ]
      }
    });
    expect(serialized).not.toContain("raw-old-phone");
    expect(serialized).not.toContain("raw-new-phone");
    expect(serialized).not.toContain("previousValue");
    expect(serialized).not.toContain("newValue");
    expect(serialized).not.toContain("raw-channel-message-id");
    expect(serialized).not.toContain("metadata");
  });

  it("preserves repository ordering for same-timestamp events", async () => {
    const eventRepository = new InMemoryInquiryEventRepository();
    const occurredAt = new Date("2026-06-22T00:00:00.000Z");

    await eventRepository.createMany([
      statusChangedEvent({
        occurredAt,
        createdAt: new Date("2026-06-22T00:00:02.000Z"),
        reason: "third"
      }),
      statusChangedEvent({
        occurredAt,
        createdAt: new Date("2026-06-22T00:00:01.000Z"),
        reason: "first"
      }),
      statusChangedEvent({
        occurredAt,
        createdAt: new Date("2026-06-22T00:00:01.000Z"),
        reason: "second"
      })
    ]);

    const history = await listInquiryEventHistory("inquiry-1", { eventRepository });

    expect(history.map((event) => event.id)).toEqual(["event-2", "event-3", "event-1"]);
    expect(history.map((event) => event.summary.reason)).toEqual([
      "first",
      "second",
      "third"
    ]);
  });
});

function baseEvent(
  overrides: Partial<
    Pick<
      CreateInquiryEventRepositoryInput,
      | "source"
      | "inquiryId"
      | "actorType"
      | "actorId"
      | "businessConfigVersionId"
      | "businessConfigKey"
      | "businessConfigVersion"
      | "occurredAt"
      | "createdAt"
    >
  > = {}
) {
  return {
    inquiryId: "inquiry-1",
    source: "manual_entry" as const,
    actorType: "system" as const,
    actorId: "system-actor",
    businessConfigVersionId: "config-version-1",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    occurredAt: new Date("2026-06-22T00:00:00.000Z"),
    createdAt: new Date("2026-06-22T00:00:00.000Z"),
    ...overrides
  };
}

function qualificationMetadataBase(overrides: Record<string, unknown> = {}) {
  return {
    inquiryId: "inquiry-1",
    source: "test_fixture",
    actorType: "system",
    actorId: "system-actor",
    actorLabel: "System Actor",
    businessConfigVersionId: "config-version-1",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    contractVersion: "ai_qualification_contract_v1",
    occurredAt: "2026-06-22T00:00:00.000Z",
    createdAt: "2026-06-22T00:00:00.000Z",
    ...overrides
  };
}

function auditMetadataBase(overrides: Record<string, unknown> = {}) {
  return {
    businessConfigVersionId: "config-version-1",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    actorType: "system",
    actorId: "system-actor",
    actorLabel: "System Actor",
    occurredAt: "2026-06-22T00:00:00.000Z",
    ...overrides
  };
}

function aiQualificationValidatedEvent(
  overrides: Partial<CreateInquiryEventRepositoryInput> & {
    metadataOverrides?: Record<string, unknown>;
  } = {}
): CreateInquiryEventRepositoryInput {
  const { metadataOverrides, ...eventOverrides } = overrides;

  return {
    ...baseEvent(eventOverrides),
    eventType: "ai_qualification_validated",
    metadata: {
      ...qualificationMetadataBase(metadataOverrides),
      aiQualificationResultId: "ai-result-1",
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      confidence: 0.91,
      missingFieldKeys: ["site_or_location"],
      isComplete: false,
      followUpReady: true,
      commitmentReady: false,
      riskFlagKeys: ["needs_staff_review"],
      suggestedRouteTargetKey: "service_operations",
      aiHumanReviewRequired: false,
      enforcedHumanReviewRequired: false,
      rationaleSummary: "The request is clear enough to qualify."
    }
  };
}

function aiQualificationRejectedEvent(): CreateInquiryEventRepositoryInput {
  return {
    ...baseEvent({ occurredAt: new Date("2026-06-22T00:00:01.000Z") }),
    eventType: "ai_qualification_rejected",
    metadata: {
      ...qualificationMetadataBase({
        occurredAt: "2026-06-22T00:00:01.000Z"
      }),
      aiQualificationResultId: "ai-result-rejected",
      validationStatus: "rejected",
      failureReason: "unknown_config_key",
      issueSummaries: [
        {
          path: "primaryCategoryKey",
          message: "Unknown configured key: repair_request."
        }
      ],
      staffReviewStatusSelected: "Ready for Review"
    }
  };
}

function routeDecidedEvent(): CreateInquiryEventRepositoryInput {
  return {
    ...baseEvent({ occurredAt: new Date("2026-06-22T00:00:01.000Z") }),
    eventType: "route_decided",
    metadata: {
      ...auditMetadataBase({
        occurredAt: "2026-06-22T00:00:01.000Z",
        policyEventKey: "routing_policy_auto_routed",
        sourceAiResultId: "ai-result-1",
        aiPrimaryCategoryKey: "service_job_request",
        aiSuggestedRouteTargetKey: "service_operations",
        policyRouteTargetKey: "service_operations",
        policyDecision: "routed",
        policyOutcome: "auto_routed",
        policyConfidence: 0.91,
        aiConfidence: 0.91,
        autoRouteThreshold: 0.85,
        requiredFieldOutcome: "complete",
        blockingRiskOutcome: "clear",
        canonicalStateChanged: true,
        configVersion: "1.0.0"
      }),
      previousDecision: null,
      decision: "routed",
      routeTargetKey: "service_operations",
      ownerId: null,
      workflowKey: null,
      assignmentMode: "rule_based",
      holdReasonKey: null,
      reason: "routing_policy:auto_routed",
      missingFieldKeys: []
    }
  };
}

function holdCreatedEvent(): CreateInquiryEventRepositoryInput {
  return {
    ...baseEvent({ occurredAt: new Date("2026-06-22T00:00:02.000Z") }),
    eventType: "hold_created",
    metadata: {
      ...auditMetadataBase({
        occurredAt: "2026-06-22T00:00:02.000Z",
        policyEventKey: "routing_policy_held_for_review",
        sourceAiResultId: "ai-result-1",
        aiPrimaryCategoryKey: "service_job_request",
        aiSuggestedRouteTargetKey: "service_operations",
        policyRouteTargetKey: null,
        policyDecision: "held",
        policyOutcome: "held_for_review",
        policyConfidence: 0.91,
        aiConfidence: 0.91,
        autoRouteThreshold: 0.85,
        requiredFieldOutcome: "missing",
        blockingRiskOutcome: "clear",
        canonicalStateChanged: true,
        configVersion: "1.0.0"
      }),
      previousHoldReasonKey: null,
      holdReasonKey: "missing_required_fields",
      reason: "routing_policy:missing_required_fields",
      missingFieldKeys: ["site_or_location"],
      assignmentMode: "rule_based"
    }
  };
}

function statusChangedEvent(
  overrides: {
    occurredAt?: Date;
    createdAt?: Date;
    reason?: string;
  } = {}
): CreateInquiryEventRepositoryInput {
  const occurredAt = overrides.occurredAt ?? new Date("2026-06-22T00:00:03.000Z");

  return {
    ...baseEvent({
      occurredAt,
      createdAt: overrides.createdAt ?? occurredAt
    }),
    eventType: "status_changed",
    metadata: {
      ...auditMetadataBase({
        occurredAt: occurredAt.toISOString()
      }),
      fromStatus: "New",
      toStatus: "Assigned",
      reason: overrides.reason ?? "routing_policy:auto_routed",
      accepted: true
    }
  };
}

function manualQualificationSavedEvent(): CreateInquiryEventRepositoryInput {
  return {
    ...baseEvent(),
    eventType: "manual_qualification_saved",
    metadata: {
      ...auditMetadataBase(),
      changes: [
        {
          field: "primaryCategoryKey",
          previousValue: null,
          newValue: "service_job_request"
        },
        {
          field: "field",
          fieldKey: "contact_details",
          previousValue: "raw-old-phone",
          newValue: "raw-new-phone"
        }
      ]
    }
  };
}

function messageReceivedEvent(): CreateInquiryEventRepositoryInput {
  return {
    ...baseEvent({
      inquiryId: null,
      businessConfigVersionId: null,
      businessConfigKey: null,
      businessConfigVersion: null
    }),
    eventType: "message_received",
    metadata: {
      channel: "demo",
      channelMessageId: "raw-channel-message-id",
      senderIdentifierPresent: true,
      senderNamePresent: true,
      receivedAt: "2026-06-22T00:00:00.000Z",
      normalizedMessageHash:
        "3b45c9b96752a7b82a54e8b7a1219f29ef66cc8da77ef8a217eb1f608eaa6d91",
      attachmentReferenceCount: 0,
      attachmentReferenceTypes: []
    }
  };
}
