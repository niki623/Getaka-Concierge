import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as followUpGuidanceRoute from "../../src/app/api/inquiries/[inquiryId]/follow-up-guidance/route";
import { InMemoryConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { InMemoryInquiryRepository } from "../../src/server/inquiries/repository";
import {
  resetInquiryServiceDependenciesForTests,
  setInquiryServiceDependenciesForTests
} from "../../src/server/inquiries/service";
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
import {
  resetSafeFollowUpGuidanceServiceDependenciesForTests,
  setSafeFollowUpGuidanceServiceDependenciesForTests,
  type SafeFollowUpGuidanceCandidate
} from "../../src/server/ai-enrichment/follow-up-guidance";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  InquiryEventRepository,
  ListInquiryEventsFilter
} from "../../src/server/status-audit/types";

let dependencies: FollowUpGuidanceRouteTestDependencies;

describe("POST /api/inquiries/[inquiryId]/follow-up-guidance", () => {
  beforeEach(async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    dependencies = {
      configRepository,
      inquiryRepository: new InMemoryInquiryRepository(),
      eventRepository: new InMemoryInquiryEventRepository(),
      aiQualificationRepository: new InMemoryAiQualificationRepository()
    };

    setInquiryServiceDependenciesForTests(dependencies);
    setAiQualificationServiceDependenciesForTests(dependencies);
    setSafeFollowUpGuidanceServiceDependenciesForTests(dependencies);
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetAiQualificationServiceDependenciesForTests();
    resetSafeFollowUpGuidanceServiceDependenciesForTests();
  });

  it("runs safe guidance and returns a compact reviewable summary", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week. Can I get a quote?");
    await seedAcceptedExtraction(inquiry.id);

    const response = await postEmptyFollowUpGuidance(inquiry.id);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.followUpGuidance).toMatchObject({
      resultId: expect.stringMatching(/^ai-qualification-/),
      sourceAiResultId: expect.stringMatching(/^ai-qualification-/),
      validationStatus: "accepted",
      runStatus: "accepted",
      guidanceKind: "customer_follow_up_prompt",
      approvalRequired: true,
      safetyDisposition: "accepted_customer_prompt",
      unsafeCommitmentCategoriesAvoided: expect.arrayContaining(["quote"]),
      primaryCategoryKey: "service_job_request",
      missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
      missingFieldLabels: ["Contact details", "Site or location", "Preferred follow-up channel"],
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      currentInquiryStatus: "New",
      staleComparedToCurrentResult: false
    });
    expect(body.followUpGuidance.suggestedNextStep).toMatchObject({
      kind: "customer_follow_up_prompt",
      requiresStaffApproval: true
    });
    expect(body).not.toHaveProperty("inquiry");
    expect(body).not.toHaveProperty("aiQualification");
    expect(body).not.toHaveProperty("validation");
  });

  it("maps unknown inquiry, malformed JSON, non-object bodies, and missing extraction safely", async () => {
    const missingResponse = await postFollowUpGuidance("missing-inquiry", {});
    expect(missingResponse.status).toBe(404);

    const invalidJsonResponse = await followUpGuidanceRoute.POST(
      new Request("http://test.local/api/inquiries/missing/follow-up-guidance", {
        method: "POST",
        body: "{"
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(invalidJsonResponse.status).toBe(400);

    const nonObjectResponse = await followUpGuidanceRoute.POST(
      new Request("http://test.local/api/inquiries/missing/follow-up-guidance", {
        method: "POST",
        body: JSON.stringify(null)
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(nonObjectResponse.status).toBe(400);

    const unknownKeyResponse = await postFollowUpGuidance("missing-inquiry", {
      actorId: "staff-1",
      approve: true
    });
    expect(unknownKeyResponse.status).toBe(400);

    const malformedActorResponse = await postFollowUpGuidance("missing-inquiry", {
      actorId: 42
    });
    expect(malformedActorResponse.status).toBe(400);

    const inquiry = await createInquiry("Need a service visit next week");
    const conflictResponse = await postFollowUpGuidance(inquiry.id, {});
    const conflictBody = await conflictResponse.json();

    expect(conflictResponse.status).toBe(409);
    expect(conflictBody.error).toContain("guidance_input_required");
  });

  it("returns 422 when unsafe guidance is persisted as a rejected AI result", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedExtraction(inquiry.id);
    setSafeFollowUpGuidanceServiceDependenciesForTests({
      ...dependencies,
      adapter: {
        generateGuidance: async (input) => unsafeInternalCandidate(input.referencedMissingFields)
      }
    });

    const response = await postFollowUpGuidance(inquiry.id, {});
    const body = await response.json();
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(response.status).toBe(422);
    expect(body.followUpGuidance).toMatchObject({
      validationStatus: "rejected",
      runStatus: "rejected",
      guidanceKind: "internal_note",
      safetyDisposition: "rejected_unsafe",
      failureReason: "unsafe_commitment_suggestion",
      missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
      missingFieldLabels: ["Contact details", "Site or location", "Preferred follow-up channel"],
      suggestedNextStep: null
    });
    expect(events.at(-1)?.metadata).toMatchObject({
      outcome: "rejected",
      missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
      missingFieldLabels: ["Contact details", "Site or location", "Preferred follow-up channel"]
    });
  });

  it("returns 500 for atomic persistence failures without leaving partial guidance current", async () => {
    const inquiry = await createInquiry("Acme needs a service visit next week.");
    await seedAcceptedExtraction(inquiry.id);
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);
    setSafeFollowUpGuidanceServiceDependenciesForTests({
      ...dependencies,
      eventRepository: new FailingEventRepository(dependencies.eventRepository)
    });

    const response = await postFollowUpGuidance(inquiry.id, {});
    const body = await response.json();
    const historyAfter = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);

    expect(response.status).toBe(500);
    expect(body.error).toBe("Unexpected follow-up guidance failure.");
    expect(historyAfter).toHaveLength(historyBefore.length);
  });
});

type FollowUpGuidanceRouteTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InMemoryInquiryEventRepository;
  aiQualificationRepository: InMemoryAiQualificationRepository;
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

async function seedAcceptedExtraction(inquiryId: string) {
  return validateAndSaveAiQualificationOutput(
    {
      inquiryId,
      candidateOutput: acceptedExtractionOutput(),
      candidateSource: "test_fixture",
      suppressStatusMutation: true
    },
    dependencies
  );
}

function postFollowUpGuidance(inquiryId: string, body: Record<string, unknown>) {
  return followUpGuidanceRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/follow-up-guidance`, {
      method: "POST",
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

function postEmptyFollowUpGuidance(inquiryId: string) {
  return followUpGuidanceRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/follow-up-guidance`, {
      method: "POST"
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

class FailingEventRepository implements InquiryEventRepository {
  constructor(private readonly delegate: InquiryEventRepository) {}

  async createMany(inputs: CreateInquiryEventRepositoryInput[]): Promise<InquiryEventRecord[]> {
    if (inputs.some((input) => input.eventType === "ai_qualification_validated")) {
      throw new Error("audit failed");
    }

    return this.delegate.createMany(inputs);
  }

  list(filter?: ListInquiryEventsFilter) {
    return this.delegate.list(filter);
  }
}

function unsafeInternalCandidate(
  referencedMissingFields: SafeFollowUpGuidanceCandidate["referencedMissingFields"]
): SafeFollowUpGuidanceCandidate {
  return {
    suggestedNextStep: "Internal note: guaranteed service resolution is available.",
    guidanceKind: "internal_note",
    guidanceRationale: "Adapter produced an unsafe internal note.",
    guidanceConfidence: 0.8,
    appliedGuidanceKeys: ["internal_next_step"],
    referencedMissingFields,
    safetyDisposition: "accepted_internal_note",
    unsafeCommitmentCategoriesAvoided: [],
    riskFlags: [],
    reviewReasonKeys: ["commitment_review"]
  };
}

function acceptedExtractionOutput(): AiQualificationOutput {
  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: ["project_inquiry"],
    extractedFields: [
      field("customer_or_organization", "Acme", "Acme", "The customer was present."),
      field("needs_or_issue_description", "service visit", "service visit", "The request was present."),
      field("timeline_or_urgency", "next week", "next week", "The timing was present.")
    ],
    missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
    confidence: 0.84,
    confidenceRationale: "The extraction preserved configured service-job context.",
    riskFlags: [],
    suggestedRoute: {
      routeTargetKey: "service_operations",
      reason: "Config route target matches the selected category.",
      confidence: 0.9
    },
    humanReviewRequired: true,
    suggestedNextStep: {
      kind: "internal_note",
      text: "Review extracted fields and missing required information before customer follow-up.",
      requiresStaffApproval: true
    }
  };
}

function field(fieldKey: string, value: string, sourceText: string, rationale: string) {
  return {
    fieldKey,
    value,
    valueMode: "provided" as const,
    confidence: 0.88,
    sourceText,
    rationale
  };
}
