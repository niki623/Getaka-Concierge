import { describe, expect, it } from "vitest";
import { InMemoryAiQualificationRepository } from "../ai-enrichment/repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput
} from "../ai-enrichment/schema";
import type {
  AiQualificationRepository,
  PersistAiQualificationResultInput
} from "../ai-enrichment/types";
import { validateAndSaveAiQualificationOutput } from "../ai-enrichment/service";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import { genericOperationsDemoConfig } from "../configuration/seed-data";
import { createBusinessConfigVersion, seedBusinessConfigurations } from "../configuration/service";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { createInquiryFromCaptureInput } from "../inquiries/service";
import { InMemoryQualificationRepository } from "../qualification/repository";
import type {
  PersistQualificationInput,
  QualificationRepository,
  SaveWithEventsOptions
} from "../qualification/types";
import { saveManualQualification } from "../qualification/service";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  InquiryEventRepository,
  ListInquiryEventsFilter
} from "../status-audit/types";
import {
  applyDeterministicRoutingPolicyForInquiry
} from "./policy";

describe("deterministic routing policy", () => {
  it("auto-routes a complete high-confidence current AI result through canonical state", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    const aiResult = await seedAcceptedAiResult(dependencies, inquiry.id);

    const result = await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result).toMatchObject({
      sourceAiResultId: aiResult.aiQualification.id,
      decision: "routed",
      outcome: "auto_routed",
      routeTargetKey: "service_operations",
      holdReasonKey: null,
      assignmentMode: "rule_based",
      aiConfidence: 0.9,
      policyConfidence: 0.9,
      autoRouteMinConfidence: 0.85,
      requiredFieldOutcome: "complete",
      blockingRiskOutcome: "clear",
      primaryReasonKey: null,
      previousStatus: "New",
      currentStatus: "Assigned",
      canonicalStateChanged: true
    });
    expect(result.qualification?.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fieldKey: "contact_details",
          value: "mara@example.com",
          valueMode: "provided",
          isMissing: false
        })
      ])
    );
    expect(result.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "service_operations",
      assignmentMode: "rule_based",
      reason: "routing_policy:auto_routed"
    });
    expect((await dependencies.inquiryRepository.findById(inquiry.id))?.status).toBe("Assigned");
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "ai_qualification_validated",
      "route_decided",
      "status_changed"
    ]);
    expect(events.find((event) => event.eventType === "route_decided")?.metadata).toMatchObject({
      policyEventKey: "routing_policy_auto_routed",
      sourceAiResultId: aiResult.aiQualification.id,
      aiPrimaryCategoryKey: "service_job_request",
      aiSuggestedRouteTargetKey: "service_operations",
      policyRouteTargetKey: "service_operations",
      policyDecision: "routed",
      policyOutcome: "auto_routed",
      policyConfidence: 0.9,
      aiConfidence: 0.9,
      autoRouteThreshold: 0.85,
      assignmentMode: "rule_based",
      decision: "routed",
      routeTargetKey: "service_operations",
      reason: "routing_policy:auto_routed",
      requiredFieldOutcome: "complete",
      blockingRiskOutcome: "clear",
      configVersion: "1.0.0"
    });
    expect(JSON.stringify(events)).not.toContain("Acme needs a service visit");
  });

  it("sets safe automatic routes to Assigned even when the inquiry was already in progress", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);
    await dependencies.inquiryRepository.updateStatus(inquiry.id, "In Progress");

    const result = await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);

    expect(result).toMatchObject({
      outcome: "auto_routed",
      previousStatus: "In Progress",
      currentStatus: "Assigned",
      canonicalStateChanged: true
    });
    expect((await dependencies.inquiryRepository.findById(inquiry.id))?.status).toBe("Assigned");
  });

  it("holds missing fields, low confidence, human escalation confidence, and blocking risk with named reasons", async () => {
    const missing = await createDependencies();
    const missingInquiry = await createInquiry(missing, "Need a service visit next week.");
    await seedAcceptedAiResult(missing, missingInquiry.id, {
      extractedFields: completeServiceJobFields().filter(
        (field) => field.fieldKey !== "site_or_location"
      ),
      missingFieldKeys: ["site_or_location"]
    });

    await expectPolicyHold(missing, missingInquiry.id, {
      primaryReasonKey: "missing_required_fields",
      holdReasonKey: "missing_required_fields",
      currentStatus: "Needs Info"
    });

    const lowConfidence = await createDependencies();
    const lowInquiry = await createInquiry(lowConfidence, "Need a service visit next week.");
    await seedAcceptedAiResult(lowConfidence, lowInquiry.id, { confidence: 0.8 });

    await expectPolicyHold(lowConfidence, lowInquiry.id, {
      primaryReasonKey: "low_confidence",
      holdReasonKey: "low_confidence",
      currentStatus: "Ready for Review"
    });

    const escalation = await createDependencies();
    const escalationInquiry = await createInquiry(escalation, "Need a service visit next week.");
    await seedAcceptedAiResult(escalation, escalationInquiry.id, { confidence: 0.49 });

    await expectPolicyHold(escalation, escalationInquiry.id, {
      primaryReasonKey: "low_confidence",
      holdReasonKey: "low_confidence",
      currentStatus: "Escalated"
    });

    const risky = await createDependencies();
    const riskyInquiry = await createInquiry(risky, "Need a service visit and quote next week.");
    await seedAcceptedAiResult(risky, riskyInquiry.id, {
      riskFlags: [
        {
          riskKey: "commitment_review",
          holdReasonKey: "commitment_requested",
          severity: "high",
          evidence: "Customer requested a quote commitment."
        }
      ],
      humanReviewRequired: true
    });

    await expectPolicyHold(risky, riskyInquiry.id, {
      primaryReasonKey: "blocking_risk",
      holdReasonKey: "commitment_requested",
      currentStatus: "Escalated"
    });

    const humanReview = await createDependencies();
    const humanReviewInquiry = await createInquiry(
      humanReview,
      "Need a service visit next week."
    );
    await humanReview.aiQualificationRepository.saveResult({
      ...rawAcceptedAiResult(humanReviewInquiry.id),
      aiHumanReviewRequired: true,
      enforcedHumanReviewRequired: true,
      reviewReasonKeys: []
    });

    await expectPolicyHold(humanReview, humanReviewInquiry.id, {
      primaryReasonKey: "blocking_risk",
      holdReasonKey: "technical_or_commercial_review",
      currentStatus: "Escalated"
    });
  });

  it("uses closed policy reason precedence and records secondary reasons", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit and quote next week.");
    await dependencies.aiQualificationRepository.saveResult({
      ...rawAcceptedAiResult(inquiry.id),
      missingFieldKeys: ["site_or_location"],
      riskFlags: [
        {
          riskKey: "commitment_review",
          holdReasonKey: "commitment_requested",
          severity: "high",
          evidence: "Customer requested a quote commitment."
        }
      ]
    });

    const result = await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);

    expect(result).toMatchObject({
      outcome: "held_for_review",
      primaryReasonKey: "blocking_risk",
      secondaryReasonKeys: expect.arrayContaining(["conflicting_fields"]),
      holdReasonKey: "commitment_requested"
    });
  });

  it("uses only the inquiry snapshot and supports home-service route vocabulary", async () => {
    const dependencies = await createDependencies();
    const homeInquiry = await createInquiry(
      dependencies,
      "Mara needs an AC repair visit at Unit 4 tomorrow.",
      {
        businessConfigKey: "home-services-demo",
        businessConfigVersion: "1.0.0"
      }
    );
    await seedAcceptedAiResult(dependencies, homeInquiry.id, homeRepairOutput());

    const result = await applyDeterministicRoutingPolicyForInquiry(
      homeInquiry.id,
      {},
      dependencies
    );

    expect(result).toMatchObject({
      outcome: "auto_routed",
      routeTargetKey: "dispatch_queue",
      businessConfigKey: "home-services-demo",
      businessConfigVersion: "1.0.0"
    });
  });

  it("uses the snapshotted config instead of active/default drift and holds missing route targets", async () => {
    const drift = await createDependencies();
    const driftInquiry = await createInquiry(drift, "Acme needs a service visit next week.");
    await createBusinessConfigVersion(
      {
        ...genericOperationsDemoConfig,
        businessConfigVersion: "1.0.1",
        isActive: true,
        isDefault: true,
        routingRules: genericOperationsDemoConfig.routingRules.map((rule) =>
          rule.categoryKey === "service_job_request"
            ? { ...rule, routeTargetKey: "general_intake" }
            : rule
        )
      },
      drift.configRepository
    );
    await seedAcceptedAiResult(drift, driftInquiry.id);

    const driftResult = await applyDeterministicRoutingPolicyForInquiry(
      driftInquiry.id,
      {},
      drift
    );

    expect(driftResult).toMatchObject({
      outcome: "auto_routed",
      routeTargetKey: "service_operations",
      businessConfigVersion: "1.0.0"
    });

    const missingRoute = await createDependencies();
    await createBusinessConfigVersion(
      {
        ...genericOperationsDemoConfig,
        businessConfigVersion: "1.0.1",
        isActive: true,
        isDefault: true,
        routingRules: genericOperationsDemoConfig.routingRules.filter(
          (rule) => rule.categoryKey !== "service_job_request"
        )
      },
      missingRoute.configRepository
    );
    const missingRouteInquiry = await createInquiry(
      missingRoute,
      "Acme needs a service visit next week.",
      {
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.1"
      }
    );
    await seedAcceptedAiResult(missingRoute, missingRouteInquiry.id, {
      suggestedRoute: {
        routeTargetKey: null,
        reason: "No configured route was available.",
        confidence: 0.9
      }
    });

    const missingRouteResult = await applyDeterministicRoutingPolicyForInquiry(
      missingRouteInquiry.id,
      {},
      missingRoute
    );

    expect(missingRouteResult).toMatchObject({
      decision: "held",
      outcome: "held_for_review",
      primaryReasonKey: "route_target_missing",
      holdReasonKey: "route_target_missing",
      currentStatus: "Ready for Review"
    });
  });

  it("does not fall back to older accepted history when the newest current result is ineligible", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);
    await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: { malformed: true },
        candidateSource: "test_fixture",
        suppressStatusMutation: true
      },
      dependencies
    );

    await expect(
      applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies)
    ).rejects.toMatchObject({
      reason: "routing_input_required"
    });
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
  });

  it("rejects stale route writes when the current AI result changes before save", async () => {
    const aiQualificationRepository = new InMemoryAiQualificationRepository();
    const dependencies = await createDependencies({ aiQualificationRepository });
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);
    dependencies.aiQualificationRepository = new CurrentChangingAiQualificationRepository(
      aiQualificationRepository,
      {
        ...rawAcceptedAiResult(inquiry.id),
        id: "newer-ai-result",
        confidence: 0.88
      }
    );

    await expect(
      applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies)
    ).rejects.toThrow("current AI result changed before routing policy could be saved");
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect((await dependencies.inquiryRepository.findById(inquiry.id))?.status).toBe("New");
    const eventTypes = (await dependencies.eventRepository.list({ inquiryId: inquiry.id })).map(
      (event) => event.eventType
    );

    expect(eventTypes).not.toContain("route_decided");
    expect(eventTypes).not.toContain("hold_created");
    expect(eventTypes).not.toContain("status_changed");
  });

  it("rejects unsupported, wrong-config, and classification-only current results without writes", async () => {
    const unsupported = await createDependencies();
    const unsupportedInquiry = await createInquiry(
      unsupported,
      "Acme needs a service visit next week."
    );
    await unsupported.aiQualificationRepository.saveResult({
      ...rawAcceptedAiResult(unsupportedInquiry.id),
      primaryCategoryKey: "out_of_scope_category",
      suggestedRoute: {
        routeTargetKey: null,
        reason: "Unsupported category has no configured route.",
        confidence: 0.9
      }
    });

    await expect(
      applyDeterministicRoutingPolicyForInquiry(unsupportedInquiry.id, {}, unsupported)
    ).rejects.toMatchObject({
      reason: "routing_input_required",
      result: expect.objectContaining({
        primaryReasonKey: "unsupported_category",
        canonicalStateChanged: false
      })
    });
    expect(await unsupported.qualificationRepository.findByInquiryId(unsupportedInquiry.id)).toBeNull();

    const wrongConfig = await createDependencies();
    const wrongConfigInquiry = await createInquiry(
      wrongConfig,
      "Acme needs a service visit next week."
    );
    await wrongConfig.aiQualificationRepository.saveResult({
      ...rawAcceptedAiResult(wrongConfigInquiry.id),
      businessConfigVersionId: "home-services-demo-1.0.0",
      businessConfigKey: "home-services-demo",
      businessConfigVersion: "1.0.0"
    });

    await expect(
      applyDeterministicRoutingPolicyForInquiry(wrongConfigInquiry.id, {}, wrongConfig)
    ).rejects.toMatchObject({
      reason: "routing_input_required",
      result: expect.objectContaining({
        primaryReasonKey: "configuration_error",
        canonicalStateChanged: false
      })
    });

    const classificationOnly = await createDependencies();
    const classificationInquiry = await createInquiry(
      classificationOnly,
      "Acme needs a service visit next week."
    );
    await classificationOnly.aiQualificationRepository.saveResult({
      ...rawAcceptedAiResult(classificationInquiry.id),
      extractedFields: [],
      missingFieldKeys: []
    });

    await expect(
      applyDeterministicRoutingPolicyForInquiry(classificationInquiry.id, {}, classificationOnly)
    ).rejects.toMatchObject({
      reason: "routing_input_required"
    });
    expect(
      await classificationOnly.qualificationRepository.findByInquiryId(classificationInquiry.id)
    ).toBeNull();

    const classificationAllMissing = await createDependencies();
    const classificationAllMissingInquiry = await createInquiry(
      classificationAllMissing,
      "Acme needs a service visit next week."
    );
    await classificationAllMissing.aiQualificationRepository.saveResult({
      ...rawAcceptedAiResult(classificationAllMissingInquiry.id),
      extractedFields: [],
      missingFieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "needs_or_issue_description",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ]
    });

    await expect(
      applyDeterministicRoutingPolicyForInquiry(
        classificationAllMissingInquiry.id,
        {},
        classificationAllMissing
      )
    ).rejects.toMatchObject({
      reason: "routing_input_required"
    });
    expect(
      await classificationAllMissing.qualificationRepository.findByInquiryId(
        classificationAllMissingInquiry.id
      )
    ).toBeNull();
  });

  it("treats non-finite configured number fields as missing", async () => {
    const dependencies = await createDependencies();
    await createBusinessConfigVersion(
      {
        ...genericOperationsDemoConfig,
        businessConfigVersion: "1.0.1",
        isActive: true,
        isDefault: true,
        fieldDefinitions: [
          ...genericOperationsDemoConfig.fieldDefinitions,
          {
            key: "estimated_quantity",
            label: "Estimated quantity",
            type: "number" as const,
            sensitive: false
          }
        ],
        requiredFieldRules: genericOperationsDemoConfig.requiredFieldRules.map((rule) =>
          rule.categoryKey === "service_job_request"
            ? { ...rule, fieldKeys: [...rule.fieldKeys, "estimated_quantity"] }
            : rule
        )
      },
      dependencies.configRepository
    );
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs infinite service visits next week.",
      {
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.1"
      }
    );
    await seedAcceptedAiResult(dependencies, inquiry.id, {
      extractedFields: [
        ...completeServiceJobFields(),
        field("estimated_quantity", "Infinity", "Infinity", "Quantity was not finite.")
      ]
    });

    const result = await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);

    expect(result).toMatchObject({
      outcome: "held_for_review",
      primaryReasonKey: "missing_required_fields",
      missingFieldKeys: ["estimated_quantity"],
      currentStatus: "Needs Info"
    });
    expect(
      result.qualification?.fields.find((storedField) => storedField.fieldKey === "estimated_quantity")
    ).toMatchObject({
      value: null,
      valueMode: "missing",
      isMissing: true
    });
  });

  it("ignores guidance text as route evidence while guidance-added risk metadata can block", async () => {
    const textOnly = await createDependencies();
    const textOnlyInquiry = await createInquiry(textOnly, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(textOnly, textOnlyInquiry.id, {
      suggestedNextStep: {
        kind: "internal_note",
        text: "Staff note: route this to general intake if the policy allows it.",
        requiresStaffApproval: true
      }
    });

    const textOnlyResult = await applyDeterministicRoutingPolicyForInquiry(
      textOnlyInquiry.id,
      {},
      textOnly
    );

    expect(textOnlyResult).toMatchObject({
      outcome: "auto_routed",
      routeTargetKey: "service_operations"
    });

    const riskyGuidance = await createDependencies();
    const riskyInquiry = await createInquiry(
      riskyGuidance,
      "Acme needs a service visit and a quote next week."
    );
    await seedAcceptedAiResult(riskyGuidance, riskyInquiry.id, {
      suggestedNextStep: {
        kind: "internal_note",
        text: "Staff note: ask a human to review the commitment request.",
        requiresStaffApproval: true
      },
      riskFlags: [
        {
          riskKey: "commitment_review",
          holdReasonKey: "commitment_requested",
          severity: "high",
          evidence: "Guidance step preserved commitment-review metadata."
        }
      ],
      humanReviewRequired: true
    });

    const riskyResult = await applyDeterministicRoutingPolicyForInquiry(
      riskyInquiry.id,
      {},
      riskyGuidance
    );

    expect(riskyResult).toMatchObject({
      outcome: "held_for_review",
      primaryReasonKey: "blocking_risk",
      holdReasonKey: "commitment_requested"
    });
  });

  it("does not mutate closed inquiries or auto-confirm escalated inquiries", async () => {
    const closed = await createDependencies();
    const closedInquiry = await createInquiry(closed, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(closed, closedInquiry.id);
    await closed.inquiryRepository.updateStatus(closedInquiry.id, "Closed");

    await expect(
      applyDeterministicRoutingPolicyForInquiry(closedInquiry.id, {}, closed)
    ).rejects.toMatchObject({
      result: expect.objectContaining({
        primaryReasonKey: "closed_inquiry",
        canonicalStateChanged: false
      })
    });
    expect((await closed.inquiryRepository.findById(closedInquiry.id))?.status).toBe("Closed");

    const escalated = await createDependencies();
    const escalatedInquiry = await createInquiry(
      escalated,
      "Acme needs a service visit next week."
    );
    await seedAcceptedAiResult(escalated, escalatedInquiry.id);
    await escalated.inquiryRepository.updateStatus(escalatedInquiry.id, "Escalated");

    await expect(
      applyDeterministicRoutingPolicyForInquiry(escalatedInquiry.id, {}, escalated)
    ).rejects.toMatchObject({
      result: expect.objectContaining({
        primaryReasonKey: "escalated_inquiry_locked",
        canonicalStateChanged: false
      })
    });
    expect((await escalated.inquiryRepository.findById(escalatedInquiry.id))?.status).toBe(
      "Escalated"
    );
  });

  it("protects manual and staff-confirmed canonical routes from policy overwrite", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);
    await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeManualServiceJobFields(),
        routeTargetKey: "general_intake",
        assignmentMode: "manual",
        actorType: "staff"
      },
      dependencies
    );
    const before = await dependencies.qualificationRepository.findByInquiryId(inquiry.id);

    const result = await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);
    const after = await dependencies.qualificationRepository.findByInquiryId(inquiry.id);

    expect(result).toMatchObject({
      decision: "no_change",
      outcome: "manual_route_protected",
      primaryReasonKey: "manual_route_protected",
      routeTargetKey: "general_intake",
      canonicalStateChanged: false
    });
    expect(after?.routeResult.id).toBe(before?.routeResult.id);
  });

  it("returns idempotent no-change for reruns and rolls back on atomic event failure", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);

    await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);
    const routeHistoryBefore = await dependencies.qualificationRepository.listRouteResults(
      inquiry.id
    );
    const eventsBefore = await dependencies.eventRepository.list({ inquiryId: inquiry.id });
    const second = await applyDeterministicRoutingPolicyForInquiry(
      inquiry.id,
      {},
      dependencies
    );
    const routeHistoryAfter = await dependencies.qualificationRepository.listRouteResults(
      inquiry.id
    );
    const eventsAfter = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(second).toMatchObject({
      decision: "no_change",
      outcome: "already_decided",
      canonicalStateChanged: false
    });
    expect(routeHistoryAfter.map((route) => route.id)).toEqual(
      routeHistoryBefore.map((route) => route.id)
    );
    expect(eventsAfter).toHaveLength(eventsBefore.length);

    await dependencies.inquiryRepository.updateStatus(inquiry.id, "Ready for Review");
    const drifted = await applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies);
    expect(drifted).toMatchObject({
      outcome: "auto_routed",
      currentStatus: "Assigned",
      canonicalStateChanged: true
    });

    const failing = await createDependencies({
      eventRepository: new FailingPolicyEventRepository(new InMemoryInquiryEventRepository())
    });
    const failingInquiry = await createInquiry(failing, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(failing, failingInquiry.id);

    await expect(
      applyDeterministicRoutingPolicyForInquiry(failingInquiry.id, {}, failing)
    ).rejects.toThrow("policy audit failed");
    expect(await failing.qualificationRepository.findByInquiryId(failingInquiry.id)).toBeNull();
    await expect(failing.qualificationRepository.listRouteResults(failingInquiry.id)).resolves.toEqual([]);
    expect((await failing.inquiryRepository.findById(failingInquiry.id))?.status).toBe("New");
    const failingEventTypes = (await failing.eventRepository.list({
      inquiryId: failingInquiry.id
    })).map((event) => event.eventType);

    expect(failingEventTypes).not.toContain("route_decided");
    expect(failingEventTypes).not.toContain("hold_created");
    expect(failingEventTypes).not.toContain("status_changed");
  });

  it("handles concurrent first-time calls without duplicate policy records", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);

    const results = await Promise.all([
      applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies),
      applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies)
    ]);
    const routeHistory = await dependencies.qualificationRepository.listRouteResults(inquiry.id);
    const routeEvents = await dependencies.eventRepository.list({
      inquiryId: inquiry.id,
      eventType: "route_decided"
    });

    expect(results.map((result) => result.outcome).sort()).toEqual([
      "already_decided",
      "auto_routed"
    ]);
    expect(routeHistory).toHaveLength(1);
    expect(routeEvents).toHaveLength(1);
  });

  it("fails closed when inquiry status changes before the policy write", async () => {
    const baseQualificationRepository = new InMemoryQualificationRepository();
    const dependencies = await createDependencies({
      qualificationRepository: new StatusChangingQualificationRepository(
        baseQualificationRepository,
        "Closed"
      )
    });
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedAiResult(dependencies, inquiry.id);

    await expect(
      applyDeterministicRoutingPolicyForInquiry(inquiry.id, {}, dependencies)
    ).rejects.toThrow("Inquiry status changed before this save.");
    expect(await baseQualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect((await dependencies.inquiryRepository.findById(inquiry.id))?.status).toBe("Closed");
  });
});

type RoutingPolicyTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InquiryEventRepository;
  aiQualificationRepository: AiQualificationRepository;
  qualificationRepository: QualificationRepository;
};

async function createDependencies(
  overrides: Partial<RoutingPolicyTestDependencies> = {}
): Promise<RoutingPolicyTestDependencies> {
  const configRepository = new InMemoryConfigurationRepository();
  await seedBusinessConfigurations(configRepository);

  return {
    configRepository,
    inquiryRepository: new InMemoryInquiryRepository(),
    eventRepository: new InMemoryInquiryEventRepository(),
    aiQualificationRepository: new InMemoryAiQualificationRepository(),
    qualificationRepository: new InMemoryQualificationRepository(),
    ...overrides
  };
}

async function createInquiry(
  dependencies: RoutingPolicyTestDependencies,
  originalMessage: string,
  configReference: { businessConfigKey?: string; businessConfigVersion?: string } = {}
) {
  const result = await createInquiryFromCaptureInput(
    {
      source: "manual_entry",
      channel: "demo",
      senderName: "Mara",
      originalMessage,
      ...configReference
    },
    dependencies
  );

  return result.inquiry;
}

async function seedAcceptedAiResult(
  dependencies: RoutingPolicyTestDependencies,
  inquiryId: string,
  overrides: Partial<AiQualificationOutput> = {}
) {
  return validateAndSaveAiQualificationOutput(
    {
      inquiryId,
      candidateOutput: {
        ...serviceJobOutput(),
        ...overrides
      },
      candidateSource: "test_fixture",
      suppressStatusMutation: true
    },
    dependencies
  );
}

async function expectPolicyHold(
  dependencies: RoutingPolicyTestDependencies,
  inquiryId: string,
  expected: {
    primaryReasonKey: string;
    holdReasonKey: string;
    currentStatus: string;
  }
) {
  const result = await applyDeterministicRoutingPolicyForInquiry(inquiryId, {}, dependencies);

  expect(result).toMatchObject({
    decision: "held",
    outcome: "held_for_review",
    primaryReasonKey: expected.primaryReasonKey,
    holdReasonKey: expected.holdReasonKey,
    currentStatus: expected.currentStatus,
    canonicalStateChanged: true
  });
  expect(result.routeResult).toMatchObject({
    decision: "held",
    assignmentMode: "rule_based",
    holdReasonKey: expected.holdReasonKey
  });
  const events = await dependencies.eventRepository.list({ inquiryId });
  const routeEvent = events.find((event) => event.eventType === "route_decided");
  const holdEvent = events.find((event) => event.eventType === "hold_created");

  expect(routeEvent?.metadata).toMatchObject({
    policyEventKey: "routing_policy_held_for_review",
    policyDecision: "held",
    policyOutcome: "held_for_review",
    decision: "held",
    assignmentMode: "rule_based",
    holdReasonKey: expected.holdReasonKey,
    reason: `routing_policy:${expected.primaryReasonKey}`,
    requiredFieldOutcome: expect.any(String),
    blockingRiskOutcome: expect.any(String),
    sourceAiResultId: expect.stringMatching(/^ai-qualification-/),
    configVersion: "1.0.0"
  });
  expect(holdEvent?.metadata).toMatchObject({
    holdReasonKey: expected.holdReasonKey,
    reason: `routing_policy:${expected.primaryReasonKey}`,
    assignmentMode: "rule_based",
    policyOutcome: "held_for_review",
    sourceAiResultId: expect.stringMatching(/^ai-qualification-/),
    requiredFieldOutcome: expect.any(String),
    blockingRiskOutcome: expect.any(String),
    configVersion: "1.0.0"
  });
}

function serviceJobOutput(): AiQualificationOutput {
  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: ["project_inquiry"],
    extractedFields: completeServiceJobFields(),
    missingFieldKeys: [],
    confidence: 0.9,
    confidenceRationale: "The message clearly asks for service work.",
    riskFlags: [],
    suggestedRoute: {
      routeTargetKey: "service_operations",
      reason: "The configured route target matches the primary category.",
      confidence: 0.9
    },
    humanReviewRequired: false,
    suggestedNextStep: {
      kind: "internal_note",
      text: "Route according to deterministic policy only.",
      requiresStaffApproval: true
    }
  };
}

function rawAcceptedAiResult(inquiryId: string) {
  return {
    ...serviceJobOutput(),
    inquiryId,
    businessConfigVersionId: "config-version-generic-operations-demo-1-0-0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    validationStatus: "accepted" as const,
    aiHumanReviewRequired: false,
    enforcedHumanReviewRequired: false,
    failureReason: null,
    validationIssues: [],
    reviewReasonKeys: [],
    candidateSource: "test_fixture" as const,
    actorType: "system" as const,
    actorId: "test-fixture",
    actorLabel: "Test fixture"
  };
}

function homeRepairOutput(): AiQualificationOutput {
  return {
    ...serviceJobOutput(),
    primaryCategoryKey: "repair_request",
    secondaryTagKeys: ["general_inquiry"],
    extractedFields: [
      field("customer_or_organization", "Mara", "Mara", "Sender name is available."),
      field("contact_details", "mara@example.com", "mara@example.com", "Contact is available."),
      field("site_or_location", "Unit 4", "Unit 4", "The location is available."),
      field("equipment_or_area", "AC", "AC", "The equipment is available."),
      field("needs_or_issue_description", "AC repair", "AC repair", "The repair need is clear."),
      field("timeline_or_urgency", "tomorrow", "tomorrow", "Urgency is available."),
      field("preferred_follow_up_channel", "Email", "mara@example.com", "Email follow-up is available.")
    ],
    suggestedRoute: {
      routeTargetKey: "dispatch_queue",
      reason: "The configured route target matches home repair.",
      confidence: 0.9
    }
  };
}

function completeServiceJobFields() {
  return [
    field("customer_or_organization", "Acme", "Acme", "The customer was present."),
    field("contact_details", "mara@example.com", "mara@example.com", "Email was present."),
    field("site_or_location", "Warehouse 2", "Warehouse 2", "The site was present."),
    field("needs_or_issue_description", "service visit", "service visit", "The need was present."),
    field("timeline_or_urgency", "next week", "next week", "The timeline was present."),
    field("preferred_follow_up_channel", "Email", "mara@example.com", "Email is the channel.")
  ];
}

function completeManualServiceJobFields() {
  return completeServiceJobFields().map((field) => ({
    fieldKey: field.fieldKey,
    value: field.value ?? undefined
  }));
}

function field(fieldKey: string, value: string, sourceText: string, rationale: string) {
  return {
    fieldKey,
    value,
    valueMode: "provided" as const,
    confidence: 0.9,
    sourceText,
    rationale
  };
}

class FailingPolicyEventRepository implements InquiryEventRepository {
  constructor(private readonly delegate: InquiryEventRepository) {}

  async createMany(inputs: CreateInquiryEventRepositoryInput[]): Promise<InquiryEventRecord[]> {
    if (inputs.some((input) => input.eventType === "route_decided")) {
      throw new Error("policy audit failed");
    }

    return this.delegate.createMany(inputs);
  }

  list(filter?: ListInquiryEventsFilter) {
    return this.delegate.list(filter);
  }
}

class CurrentChangingAiQualificationRepository implements AiQualificationRepository {
  private readCount = 0;

  constructor(
    private readonly delegate: InMemoryAiQualificationRepository,
    private readonly replacement: PersistAiQualificationResultInput
  ) {}

  async findCurrentByInquiryId(inquiryId: string) {
    this.readCount += 1;

    if (this.readCount === 2) {
      await this.delegate.saveResult(this.replacement);
    }

    return this.delegate.findCurrentByInquiryId(inquiryId);
  }

  listByInquiryId(inquiryId: string) {
    return this.delegate.listByInquiryId(inquiryId);
  }

  saveResult(input: PersistAiQualificationResultInput) {
    return this.delegate.saveResult(input);
  }

  saveResultWithEvents(
    input: PersistAiQualificationResultInput,
    options: Parameters<NonNullable<AiQualificationRepository["saveResultWithEvents"]>>[1]
  ) {
    return this.delegate.saveResultWithEvents(input, options);
  }
}

class StatusChangingQualificationRepository implements QualificationRepository {
  constructor(
    private readonly delegate: InMemoryQualificationRepository,
    private readonly status: Parameters<InMemoryInquiryRepository["updateStatus"]>[1]
  ) {}

  findByInquiryId(inquiryId: string) {
    return this.delegate.findByInquiryId(inquiryId);
  }

  listRouteResults(inquiryId: string) {
    return this.delegate.listRouteResults(inquiryId);
  }

  saveSnapshot(input: PersistQualificationInput) {
    return this.delegate.saveSnapshot(input);
  }

  async saveSnapshotWithEvents(input: PersistQualificationInput, options: SaveWithEventsOptions) {
    await options.inquiryRepository.updateStatus(input.inquiryId, this.status);
    return this.delegate.saveSnapshotWithEvents(input, options);
  }
}
