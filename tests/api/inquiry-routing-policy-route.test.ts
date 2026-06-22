import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as routingPolicyRoute from "../../src/app/api/inquiries/[inquiryId]/routing-policy/route";
import { InMemoryAiQualificationRepository } from "../../src/server/ai-enrichment/repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput
} from "../../src/server/ai-enrichment/schema";
import {
  resetAiQualificationServiceDependenciesForTests,
  setAiQualificationServiceDependenciesForTests,
  validateAndSaveAiQualificationOutput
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
  setQualificationServiceDependenciesForTests,
  saveManualQualification
} from "../../src/server/qualification/service";
import {
  resetRoutingPolicyServiceDependenciesForTests,
  setRoutingPolicyServiceDependenciesForTests
} from "../../src/server/routing";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  InquiryEventRepository,
  ListInquiryEventsFilter
} from "../../src/server/status-audit/types";

let dependencies: RoutingPolicyRouteTestDependencies;

describe("POST /api/inquiries/[inquiryId]/routing-policy", () => {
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
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetAiQualificationServiceDependenciesForTests();
    resetQualificationServiceDependenciesForTests();
    resetRoutingPolicyServiceDependenciesForTests();
  });

  it("auto-routes eligible current AI output and returns a compact policy summary", async () => {
    const inquiry = await createInquiry("Acme needs a service visit at Warehouse 2 next week.");
    await seedAcceptedAiResult(inquiry.id);

    const response = await postRoutingPolicy(inquiry.id, {});
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.routingPolicy).toMatchObject({
      routeResultId: expect.stringMatching(/^route-result-/),
      qualificationId: expect.stringMatching(/^qualification-/),
      sourceAiResultId: expect.stringMatching(/^ai-qualification-/),
      decision: "routed",
      outcome: "auto_routed",
      routeTargetKey: "service_operations",
      holdReasonKey: null,
      assignmentMode: "rule_based",
      policyConfidence: 0.9,
      autoRouteMinConfidence: 0.85,
      requiredFieldOutcome: "complete",
      blockingRiskOutcome: "clear",
      reason: "routing_policy:auto_routed",
      previousStatus: "New",
      currentStatus: "Assigned",
      canonicalStateChanged: true
    });
    expect(body).not.toHaveProperty("inquiry");
    expect(body).not.toHaveProperty("aiQualification");
    expect(body).not.toHaveProperty("validation");
  });

  it("maps no-op, invalid request, not-found, input-required, and protected states safely", async () => {
    const invalidJsonResponse = await routingPolicyRoute.POST(
      new Request("http://test.local/api/inquiries/missing/routing-policy", {
        method: "POST",
        body: "{"
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(invalidJsonResponse.status).toBe(400);

    const nonObjectResponse = await routingPolicyRoute.POST(
      new Request("http://test.local/api/inquiries/missing/routing-policy", {
        method: "POST",
        body: JSON.stringify(null)
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(nonObjectResponse.status).toBe(400);

    const missingResponse = await postRoutingPolicy("missing-inquiry", {});
    expect(missingResponse.status).toBe(404);

    const noCurrent = await createInquiry("Need a service visit next week.");
    const noCurrentResponse = await postRoutingPolicy(noCurrent.id, {});
    const noCurrentBody = await noCurrentResponse.json();
    expect(noCurrentResponse.status).toBe(422);
    expect(noCurrentBody.routingPolicy).toMatchObject({
      outcome: "no_current_ai_result",
      canonicalStateChanged: false
    });

    const protectedInquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedAiResult(protectedInquiry.id);
    await saveManualQualification(
      {
        inquiryId: protectedInquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeManualServiceJobFields(),
        routeTargetKey: "general_intake",
        assignmentMode: "manual",
        actorType: "staff"
      },
      dependencies
    );
    const protectedResponse = await postRoutingPolicy(protectedInquiry.id, {});
    const protectedBody = await protectedResponse.json();
    expect(protectedResponse.status).toBe(409);
    expect(protectedBody.routingPolicy).toMatchObject({
      outcome: "manual_route_protected",
      routeTargetKey: "general_intake",
      canonicalStateChanged: false
    });

    const closedInquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedAiResult(closedInquiry.id);
    await dependencies.inquiryRepository.updateStatus(closedInquiry.id, "Closed");
    const closedResponse = await postRoutingPolicy(closedInquiry.id, {});
    const closedBody = await closedResponse.json();
    expect(closedResponse.status).toBe(409);
    expect(closedBody.routingPolicy).toMatchObject({
      primaryReasonKey: "closed_inquiry",
      canonicalStateChanged: false
    });
  });

  it("returns held and idempotent outcomes with stable status mapping", async () => {
    const lowConfidenceInquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedAiResult(lowConfidenceInquiry.id, { confidence: 0.8 });

    const heldResponse = await postRoutingPolicy(lowConfidenceInquiry.id, {});
    const heldBody = await heldResponse.json();
    expect(heldResponse.status).toBe(201);
    expect(heldBody.routingPolicy).toMatchObject({
      decision: "held",
      outcome: "held_for_review",
      holdReasonKey: "low_confidence",
      currentStatus: "Ready for Review",
      canonicalStateChanged: true
    });

    const autoInquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedAiResult(autoInquiry.id);
    expect((await postRoutingPolicy(autoInquiry.id, {})).status).toBe(201);

    const rerunResponse = await postRoutingPolicy(autoInquiry.id, {});
    const rerunBody = await rerunResponse.json();
    expect(rerunResponse.status).toBe(200);
    expect(rerunBody.routingPolicy).toMatchObject({
      outcome: "already_decided",
      canonicalStateChanged: false
    });
  });

  it("returns 500 for atomic policy failures without partial canonical writes", async () => {
    dependencies.eventRepository = new FailingPolicyEventRepository(dependencies.eventRepository);
    setRoutingPolicyServiceDependenciesForTests(dependencies);
    const inquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedAiResult(inquiry.id);

    const response = await postRoutingPolicy(inquiry.id, {});
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toBe("Unexpected routing policy failure.");
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect((await dependencies.inquiryRepository.findById(inquiry.id))?.status).toBe("New");
  });
});

type RoutingPolicyRouteTestDependencies = {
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

async function seedAcceptedAiResult(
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

function postRoutingPolicy(inquiryId: string, body: Record<string, unknown>) {
  return routingPolicyRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/routing-policy`, {
      method: "POST",
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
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
