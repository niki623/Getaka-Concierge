import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as fieldExtractionRoute from "../../src/app/api/inquiries/[inquiryId]/field-extraction/route";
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
  resetInquiryFieldExtractionServiceDependenciesForTests,
  setInquiryFieldExtractionServiceDependenciesForTests,
  type InquiryFieldExtractionAdapter,
  type InquiryFieldExtractionCandidate
} from "../../src/server/ai-enrichment/field-extraction";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";

let dependencies: FieldExtractionRouteTestDependencies;

describe("POST /api/inquiries/[inquiryId]/field-extraction", () => {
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
    setInquiryFieldExtractionServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeExtractionAdapter({
        extractedFields: completeServiceJobFields(),
        fieldConfidence: 0.88,
        fieldRationale: "Extracted service details from bounded inquiry text."
      })
    });
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetAiQualificationServiceDependenciesForTests();
    resetInquiryFieldExtractionServiceDependenciesForTests();
  });

  it("runs extraction and returns a compact saved-candidate summary", async () => {
    const inquiry = await createInquiry(
      "Acme needs a service visit at Warehouse 2 next week. Email mara@example.com."
    );
    await seedAcceptedClassification(inquiry.id);

    const response = await postFieldExtraction(inquiry.id, {});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.fieldExtraction).toMatchObject({
      resultId: expect.stringMatching(/^ai-qualification-/),
      validationStatus: "accepted",
      enforcedHumanReviewRequired: false,
      primaryCategoryKey: "service_job_request",
      missingFieldKeys: [],
      isComplete: true,
      followUpReady: true,
      commitmentReady: true,
      suggestedRouteTargetKey: "service_operations",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      currentInquiryStatus: "New"
    });
    expect(body.fieldExtraction.extractedFields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fieldKey: "contact_details", value: "mara@example.com" })
      ])
    );
    expect(body).not.toHaveProperty("inquiry");
    expect(body).not.toHaveProperty("aiQualification");
    expect(body).not.toHaveProperty("validation");
  });

  it("maps unknown inquiry, malformed JSON, non-object bodies, and missing classification safely", async () => {
    const missingResponse = await postFieldExtraction("missing-inquiry", {});
    expect(missingResponse.status).toBe(404);

    const invalidJsonResponse = await fieldExtractionRoute.POST(
      new Request("http://test.local/api/inquiries/missing/field-extraction", {
        method: "POST",
        body: "{"
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(invalidJsonResponse.status).toBe(400);

    const nonObjectResponse = await fieldExtractionRoute.POST(
      new Request("http://test.local/api/inquiries/missing/field-extraction", {
        method: "POST",
        body: JSON.stringify(null)
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(nonObjectResponse.status).toBe(400);

    const inquiry = await createInquiry("Need a service visit next week");
    const conflictResponse = await postFieldExtraction(inquiry.id, {});
    const conflictBody = await conflictResponse.json();

    expect(conflictResponse.status).toBe(409);
    expect(conflictBody.error).toContain("classification_required_first");
  });

  it("persists invalid field values as bounded rejected extraction results", async () => {
    const inquiry = await createInquiry("Need a service visit next week. Photos attached.");
    await seedAcceptedClassification(inquiry.id);
    setInquiryFieldExtractionServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeExtractionAdapter({
        extractedFields: [
          ...completeServiceJobFields(),
          {
            fieldKey: "available_documents_or_media",
            value: true,
            valueMode: "provided",
            confidence: 0.8,
            sourceText: "Photos attached.",
            rationale: "Invalid value type should reject through the contract."
          }
        ],
        fieldConfidence: 0.81,
        fieldRationale: "Adapter returned a malformed attachment-reference field."
      })
    });

    const response = await postFieldExtraction(inquiry.id, {});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.fieldExtraction).toMatchObject({
      validationStatus: "rejected",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: null,
      suggestedRouteTargetKey: null,
      currentInquiryStatus: "New"
    });
    expect(body.fieldExtraction.failureReason).toBe("unknown_config_key");
  });
});

type FieldExtractionRouteTestDependencies = {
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

async function seedAcceptedClassification(inquiryId: string) {
  return validateAndSaveAiQualificationOutput(
    {
      inquiryId,
      candidateOutput: acceptedClassificationOutput(),
      candidateSource: "test_fixture"
    },
    dependencies
  );
}

function postFieldExtraction(inquiryId: string, body: Record<string, unknown>) {
  return fieldExtractionRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/field-extraction`, {
      method: "POST",
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

function fakeExtractionAdapter(
  candidate: InquiryFieldExtractionCandidate
): InquiryFieldExtractionAdapter {
  return {
    extractFields: async () => candidate
  };
}

function completeServiceJobFields() {
  return [
    field("customer_or_organization", "Acme", "Acme", "The customer named the organization."),
    field("contact_details", "mara@example.com", "mara@example.com", "Email address was present."),
    field("site_or_location", "Warehouse 2", "Warehouse 2", "The site was present."),
    field("needs_or_issue_description", "service visit", "service visit", "The request was present."),
    field("timeline_or_urgency", "next week", "next week", "The timing was present."),
    field("preferred_follow_up_channel", "Email", "mara@example.com", "Email is the present channel.")
  ];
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

function acceptedClassificationOutput(): AiQualificationOutput {
  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: ["project_inquiry"],
    extractedFields: completeServiceJobFields(),
    missingFieldKeys: [],
    confidence: 0.91,
    confidenceRationale: "The message clearly asks for a service visit.",
    riskFlags: [],
    suggestedRoute: {
      routeTargetKey: "service_operations",
      reason: "Config route target matches the selected category.",
      confidence: 0.9
    },
    humanReviewRequired: false,
    suggestedNextStep: {
      kind: "internal_note",
      text: "Review the accepted classification before downstream handling.",
      requiresStaffApproval: true
    }
  };
}
