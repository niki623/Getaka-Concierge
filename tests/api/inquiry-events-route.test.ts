import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as aiQualificationRoute from "../../src/app/api/inquiries/[inquiryId]/ai-qualification/route";
import * as routingPolicyRoute from "../../src/app/api/inquiries/[inquiryId]/routing-policy/route";
import * as eventsRoute from "../../src/app/api/inquiries/[inquiryId]/events/route";
import { InMemoryAiQualificationRepository } from "../../src/server/ai-enrichment/repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput
} from "../../src/server/ai-enrichment/schema";
import {
  resetAiQualificationServiceDependenciesForTests,
  setAiQualificationServiceDependenciesForTests
} from "../../src/server/ai-enrichment/service";
import { InMemoryConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { InMemoryInquiryRepository } from "../../src/server/inquiries/repository";
import {
  resetInquiryServiceDependenciesForTests,
  setInquiryServiceDependenciesForTests
} from "../../src/server/inquiries/service";
import { InMemoryQualificationRepository } from "../../src/server/qualification/repository";
import {
  resetQualificationServiceDependenciesForTests,
  setQualificationServiceDependenciesForTests
} from "../../src/server/qualification/service";
import {
  resetRoutingPolicyServiceDependenciesForTests,
  setRoutingPolicyServiceDependenciesForTests
} from "../../src/server/routing";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";
import {
  resetInquiryEventHistoryDependenciesForTests,
  setInquiryEventHistoryDependenciesForTests
} from "../../src/server/status-audit/history";
import type { InquiryEventRepository } from "../../src/server/status-audit/types";

let dependencies: InquiryEventsRouteTestDependencies;

describe("GET /api/inquiries/[inquiryId]/events", () => {
  beforeEach(async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    dependencies = {
      configRepository,
      inquiryRepository: new InMemoryInquiryRepository(),
      eventRepository: new InMemoryInquiryEventRepository(),
      aiQualificationRepository: new InMemoryAiQualificationRepository(),
      qualificationRepository: new InMemoryQualificationRepository()
    };

    setInquiryServiceDependenciesForTests(dependencies);
    setAiQualificationServiceDependenciesForTests(dependencies);
    setQualificationServiceDependenciesForTests(dependencies);
    setRoutingPolicyServiceDependenciesForTests(dependencies);
    setInquiryEventHistoryDependenciesForTests(dependencies);
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetAiQualificationServiceDependenciesForTests();
    resetQualificationServiceDependenciesForTests();
    resetRoutingPolicyServiceDependenciesForTests();
    resetInquiryEventHistoryDependenciesForTests();
  });

  it("returns compact qualification-completed and route-decided history for an auto-route", async () => {
    const inquiry = await createInquiry(
      "SECRET_ORIGINAL_MESSAGE: Acme needs a service visit at Warehouse 2 next week."
    );
    await postAiQualification(inquiry.id, serviceJobOutput());
    await postRoutingPolicy(inquiry.id);

    const response = await getEvents(inquiry.id);
    const body = await response.json();
    const serialized = JSON.stringify(body);

    expect(response.status).toBe(200);
    expect(body.events.map((event: { eventKey: string }) => event.eventKey)).toEqual([
      "qualification_completed",
      "route_decided",
      "status_changed"
    ]);
    expect(body.events[0]).toMatchObject({
      eventType: "ai_qualification_validated",
      eventKey: "qualification_completed",
      actorType: "system",
      businessConfigVersion: "1.0.0",
      summary: {
        aiQualificationResultId: expect.stringMatching(/^ai-qualification-/),
        primaryCategoryKey: "service_job_request",
        confidence: 0.9,
        missingFieldKeys: [],
        isComplete: true,
        followUpReady: true,
        commitmentReady: true,
        riskFlagKeys: [],
        suggestedRouteTargetKey: "service_operations",
        aiHumanReviewRequired: false,
        enforcedHumanReviewRequired: false
      }
    });
    expect(body.events[1]).toMatchObject({
      eventType: "route_decided",
      eventKey: "route_decided",
      actorType: "system",
      summary: {
        decision: "routed",
        routeTargetKey: "service_operations",
        assignmentMode: "rule_based",
        reason: "routing_policy:auto_routed",
        sourceAiResultId: body.events[0].summary.aiQualificationResultId,
        policyOutcome: "auto_routed",
        policyConfidence: 0.9,
        policyDecision: "routed"
      }
    });
    expect(serialized).not.toContain("metadata");
    expect(serialized).not.toContain("SECRET_ORIGINAL_MESSAGE");
    expect(serialized).not.toContain("rawModelResponse");
    expect(serialized).not.toContain("connectorPayload");
  });

  it("returns held policy history with a named hold reason", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week.");
    await postAiQualification(inquiry.id, {
      ...serviceJobOutput(),
      extractedFields: completeServiceJobFields().filter(
        (field) => field.fieldKey !== "site_or_location"
      ),
      missingFieldKeys: ["site_or_location"]
    });
    await postRoutingPolicy(inquiry.id);

    const response = await getEvents(inquiry.id);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.events.map((event: { eventKey: string }) => event.eventKey)).toEqual([
      "qualification_completed",
      "status_changed",
      "route_decided",
      "hold_created",
      "status_changed"
    ]);
    expect(body.events[3]).toMatchObject({
      eventType: "hold_created",
      eventKey: "hold_created",
      summary: {
        holdReasonKey: "missing_required_fields",
        reason: "routing_policy:missing_required_fields",
        missingFieldKeys: ["site_or_location"],
        policyOutcome: "held_for_review",
        requiredFieldOutcome: "missing"
      }
    });
  });

  it("keeps rejected AI output visible without masquerading as qualification completed", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week.");
    await postAiQualification(inquiry.id, {
      ...serviceJobOutput(),
      primaryCategoryKey: "repair_request"
    });

    const response = await getEvents(inquiry.id);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.events.map((event: { eventKey: string }) => event.eventKey)).toEqual([
      "qualification_rejected",
      "status_changed"
    ]);
    expect(body.events.map((event: { eventKey: string }) => event.eventKey)).not.toContain(
      "qualification_completed"
    );
    expect(body.events[0]).toMatchObject({
      eventType: "ai_qualification_rejected",
      summary: {
        failureReason: "unknown_config_key",
        staffReviewStatusSelected: "Ready for Review"
      }
    });
  });

  it("returns empty history for known inquiries with no listed events and 404 for unknown inquiries", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week.");

    const knownResponse = await getEvents(inquiry.id);
    const knownBody = await knownResponse.json();
    const missingResponse = await getEvents("missing-inquiry");
    const missingBody = await missingResponse.json();

    expect(knownResponse.status).toBe(200);
    expect(knownBody).toEqual({ events: [] });
    expect(missingResponse.status).toBe(404);
    expect(missingBody).toEqual({ error: "Inquiry not found." });
  });

  it("does not grow policy history after an unchanged idempotent rerun", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week.");
    await postAiQualification(inquiry.id, serviceJobOutput());

    await postRoutingPolicy(inquiry.id);
    const before = await (await getEvents(inquiry.id)).json();
    await postRoutingPolicy(inquiry.id);
    const after = await (await getEvents(inquiry.id)).json();

    const policyKeys = new Set(["route_decided", "hold_created", "status_changed"]);
    const beforePolicyCount = before.events.filter((event: { eventKey: string }) =>
      policyKeys.has(event.eventKey)
    ).length;
    const afterPolicyCount = after.events.filter((event: { eventKey: string }) =>
      policyKeys.has(event.eventKey)
    ).length;

    expect(afterPolicyCount).toBe(beforePolicyCount);
    expect(after.events).toHaveLength(before.events.length);
  });
});

type InquiryEventsRouteTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InquiryEventRepository;
  aiQualificationRepository: InMemoryAiQualificationRepository;
  qualificationRepository: InMemoryQualificationRepository;
};

async function createInquiry(originalMessage: string) {
  const response = await inquiriesRoute.POST(
    new Request("http://test.local/api/inquiries", {
      method: "POST",
      body: JSON.stringify({
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage
      })
    })
  );
  const body = await response.json();

  return body.inquiry as { id: string };
}

function postAiQualification(inquiryId: string, body: Record<string, unknown>) {
  return aiQualificationRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/ai-qualification`, {
      method: "POST",
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

function postRoutingPolicy(inquiryId: string) {
  return routingPolicyRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/routing-policy`, {
      method: "POST",
      body: JSON.stringify({})
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

function getEvents(inquiryId: string) {
  return eventsRoute.GET(new Request(`http://test.local/api/inquiries/${inquiryId}/events`), {
    params: Promise.resolve({ inquiryId })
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
