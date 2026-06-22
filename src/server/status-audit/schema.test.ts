import { describe, expect, it } from "vitest";
import {
  createInquiryEventRepositoryInputSchema,
  aiQualificationRejectedEventMetadataSchema,
  aiQualificationValidatedEventMetadataSchema,
  duplicateDetectedEventMetadataSchema,
  duplicateSuspectedEventMetadataSchema,
  inquiryCreatedEventMetadataSchema,
  inquiryEventActorTypeSchema,
  inquiryEventRecordSchema,
  inquiryEventTypeSchema,
  messageReceivedEventMetadataSchema
} from "./schema";

describe("inquiry event schema", () => {
  it("defines the foundational event and actor contracts", () => {
    expect(inquiryEventTypeSchema.options).toEqual([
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
    expect(inquiryEventActorTypeSchema.options).toEqual(["staff", "system", "channel"]);
  });

  it("validates AI qualification validated and rejected metadata", () => {
    const baseMetadata = {
      inquiryId: "inquiry-1",
      source: "test_fixture",
      actorType: "system",
      actorId: "ai-contract-test",
      actorLabel: "AI contract test",
      businessConfigVersionId: "config-version-1",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      contractVersion: "ai_qualification_contract_v1",
      occurredAt: "2026-06-18T01:30:00.000Z",
      createdAt: "2026-06-18T01:30:00.000Z"
    };

    expect(
      createInquiryEventRepositoryInputSchema.parse({
        inquiryId: "inquiry-1",
        eventType: "ai_qualification_validated",
        source: "manual_entry",
        actorType: "system",
        actorId: "ai-contract-test",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        metadata: aiQualificationValidatedEventMetadataSchema.parse({
          ...baseMetadata,
          aiQualificationResultId: "ai-result-1",
          primaryCategoryKey: "service_job_request",
          secondaryTagKeys: ["project_inquiry"],
          confidence: 0.91,
          missingFieldKeys: [],
          isComplete: true,
          followUpReady: true,
          commitmentReady: true,
          riskFlagKeys: [],
          suggestedRouteTargetKey: "service_operations",
          aiHumanReviewRequired: false,
          enforcedHumanReviewRequired: false,
          rationaleSummary: "The message clearly asks for a service visit."
        }),
        occurredAt: new Date("2026-06-18T01:30:00.000Z"),
        createdAt: new Date("2026-06-18T01:30:00.000Z")
      }).metadata
    ).toMatchObject({
      aiQualificationResultId: "ai-result-1",
      primaryCategoryKey: "service_job_request"
    });

    expect(
      createInquiryEventRepositoryInputSchema.parse({
        inquiryId: "inquiry-1",
        eventType: "ai_qualification_rejected",
        source: "manual_entry",
        actorType: "system",
        actorId: "ai-contract-test",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        metadata: aiQualificationRejectedEventMetadataSchema.parse({
          ...baseMetadata,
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
        }),
        occurredAt: new Date("2026-06-18T01:30:00.000Z"),
        createdAt: new Date("2026-06-18T01:30:00.000Z")
      }).metadata
    ).toMatchObject({
      failureReason: "unknown_config_key",
      staffReviewStatusSelected: "Ready for Review"
    });

    expect(() =>
      aiQualificationRejectedEventMetadataSchema.parse({
        ...baseMetadata,
        aiQualificationResultId: "ai-result-rejected",
        validationStatus: "rejected",
        failureReason: "unknown_config_key",
        issueSummaries: [],
        staffReviewStatusSelected: "Ready for Review"
      })
    ).toThrow();
  });

  it("validates qualification and routing audit metadata", () => {
    const baseMetadata = {
      businessConfigVersionId: "config-version-1",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      actorType: "staff",
      actorId: "demo-staff",
      actorLabel: "Demo Staff",
      occurredAt: "2026-06-18T01:30:00.000Z",
      note: "Internal note only"
    };

    expect(
      createInquiryEventRepositoryInputSchema.parse({
        inquiryId: "inquiry-1",
        eventType: "manual_qualification_saved",
        source: "manual_entry",
        actorType: "staff",
        actorId: "demo-staff",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        metadata: {
          ...baseMetadata,
          changes: [
            {
              field: "primaryCategoryKey",
              previousValue: null,
              newValue: "service_job_request"
            },
            {
              field: "field",
              fieldKey: "contact_details",
              previousValue: null,
              newValue: "mara@example.com"
            }
          ]
        },
        occurredAt: new Date("2026-06-18T01:30:00.000Z")
      }).metadata
    ).toMatchObject({
      changes: expect.arrayContaining([
        expect.objectContaining({
          field: "primaryCategoryKey",
          previousValue: null,
          newValue: "service_job_request"
        })
      ])
    });

    expect(
      createInquiryEventRepositoryInputSchema.parse({
        inquiryId: "inquiry-1",
        eventType: "route_decided",
        source: "manual_entry",
        actorType: "staff",
        actorId: "demo-staff",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        metadata: {
          ...baseMetadata,
          policyEventKey: "routing_policy_held_for_review",
          sourceAiResultId: "ai-result-1",
          aiPrimaryCategoryKey: "service_job_request",
          aiSuggestedRouteTargetKey: "service_operations",
          policyRouteTargetKey: null,
          policyDecision: "held",
          policyOutcome: "held_for_review",
          policyConfidence: 0.8,
          aiConfidence: 0.8,
          autoRouteThreshold: 0.85,
          requiredFieldOutcome: "missing",
          blockingRiskOutcome: "clear",
          canonicalStateChanged: true,
          configVersion: "1.0.0",
          previousDecision: null,
          decision: "held",
          routeTargetKey: null,
          ownerId: null,
          workflowKey: null,
          assignmentMode: "rule_based",
          holdReasonKey: "missing_required_fields",
          reason: "missing_required_fields",
          missingFieldKeys: ["contact_details"]
        },
        occurredAt: new Date("2026-06-18T01:30:00.001Z")
      }).metadata
    ).toMatchObject({
      decision: "held",
      holdReasonKey: "missing_required_fields",
      missingFieldKeys: ["contact_details"],
      sourceAiResultId: "ai-result-1",
      policyOutcome: "held_for_review"
    });

    expect(
      createInquiryEventRepositoryInputSchema.parse({
        inquiryId: "inquiry-1",
        eventType: "hold_created",
        source: "manual_entry",
        actorType: "staff",
        actorId: "demo-staff",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        metadata: {
          ...baseMetadata,
          policyEventKey: "routing_policy_held_for_review",
          sourceAiResultId: "ai-result-1",
          aiPrimaryCategoryKey: "service_job_request",
          aiSuggestedRouteTargetKey: "service_operations",
          policyRouteTargetKey: null,
          policyDecision: "held",
          policyOutcome: "held_for_review",
          policyConfidence: 0.8,
          aiConfidence: 0.8,
          autoRouteThreshold: 0.85,
          requiredFieldOutcome: "missing",
          blockingRiskOutcome: "clear",
          canonicalStateChanged: true,
          configVersion: "1.0.0",
          previousHoldReasonKey: null,
          holdReasonKey: "missing_required_fields",
          reason: "routing_policy:missing_required_fields",
          missingFieldKeys: ["contact_details"],
          assignmentMode: "rule_based"
        },
        occurredAt: new Date("2026-06-18T01:30:00.002Z")
      }).metadata
    ).toMatchObject({
      holdReasonKey: "missing_required_fields",
      reason: "routing_policy:missing_required_fields",
      missingFieldKeys: ["contact_details"],
      sourceAiResultId: "ai-result-1",
      policyOutcome: "held_for_review"
    });

    expect(() =>
      createInquiryEventRepositoryInputSchema.parse({
        inquiryId: "inquiry-1",
        eventType: "manual_qualification_saved",
        source: "manual_entry",
        actorType: "staff",
        actorId: "demo-staff",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        metadata: {
          ...baseMetadata,
          originalMessage: "Do not duplicate raw message content",
          changes: []
        },
        occurredAt: new Date("2026-06-18T01:30:00.000Z")
      })
    ).toThrow();
  });

  it("validates message metadata without duplicating message text", () => {
    const metadata = messageReceivedEventMetadataSchema.parse({
      channel: "demo",
      channelMessageId: null,
      senderIdentifierPresent: true,
      senderNamePresent: false,
      receivedAt: "2026-06-18T01:30:00.000Z",
      normalizedMessageHash:
        "3b45c9b96752a7b82a54e8b7a1219f29ef66cc8da77ef8a217eb1f608eaa6d91",
      attachmentReferenceCount: 2,
      attachmentReferenceTypes: ["photo", "document"]
    });

    expect(metadata.attachmentReferenceTypes).toEqual(["photo", "document"]);
    expect(() =>
      messageReceivedEventMetadataSchema.parse({
        ...metadata,
        attachmentReferenceCount: 1
      })
    ).toThrow();
    expect(() =>
      messageReceivedEventMetadataSchema.parse({
        ...metadata,
        originalMessage: "Do not copy sensitive message text"
      })
    ).toThrow();
  });

  it("validates event records against existing inbound source values", () => {
    const event = inquiryEventRecordSchema.parse({
      id: "event-1",
      inquiryId: "inquiry-1",
      eventType: "inquiry_created",
      source: "manual_entry",
      actorType: "staff",
      actorId: null,
      businessConfigVersionId: "config-version-1",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      metadata: inquiryCreatedEventMetadataSchema.parse({
        inquiryId: "inquiry-1",
        status: "New",
        processingStatus: "Pending",
        businessConfigVersionId: "config-version-1",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0",
        source: "manual_entry",
        channel: "demo"
      }),
      occurredAt: new Date("2026-06-18T01:30:00.001Z"),
      createdAt: new Date("2026-06-18T01:30:00.001Z")
    });

    expect(event.source).toBe("manual_entry");
    expect(() =>
      createInquiryEventRepositoryInputSchema.parse({
        ...event,
        source: "event_only"
      })
    ).toThrow();

    expect(() =>
      createInquiryEventRepositoryInputSchema.parse({
        ...event,
        id: undefined,
        inquiryId: null,
        createdAt: undefined
      })
    ).toThrow();
  });

  it("keeps duplicate metadata structured for later audit", () => {
    expect(
      duplicateDetectedEventMetadataSchema.parse({
        disposition: "existing_returned",
        matchType: "channel_message_id",
        matchedInquiryId: "inquiry-1",
        channel: "messenger",
        channelMessageId: "mid-1",
        matchedOn: ["channel", "channel_message_id"],
        checkedAt: "2026-06-18T01:30:00.000Z",
        actorType: "channel"
      })
    ).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedOn: ["channel", "channel_message_id"]
    });
    expect(
      duplicateSuspectedEventMetadataSchema.parse({
        disposition: "duplicate_candidate_created",
        matchType: "sender_normalized_message_window",
        candidateInquiryId: "inquiry-2",
        matchedInquiryId: "inquiry-1",
        reason: "duplicate_suspected",
        windowMs: 86_400_000,
        channel: "demo",
        matchedOn: [
          "channel",
          "sender_identity",
          "normalized_message_hash",
          "received_at_window"
        ],
        checkedAt: "2026-06-18T01:30:00.000Z",
        actorType: "staff"
      })
    ).toMatchObject({
      disposition: "duplicate_candidate_created",
      channel: "demo"
    });
    expect(() =>
      duplicateDetectedEventMetadataSchema.parse({
        disposition: "existing_returned",
        matchType: "channel_message_id",
        matchedInquiryId: "inquiry-1",
        channel: "messenger",
        channelMessageId: "mid-1",
        matchedOn: ["channel"],
        checkedAt: "2026-06-18T01:30:00.000Z",
        actorType: "channel"
      })
    ).toThrow();
  });
});
