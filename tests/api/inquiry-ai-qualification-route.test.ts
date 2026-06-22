import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as aiQualificationRoute from "../../src/app/api/inquiries/[inquiryId]/ai-qualification/route";
import { InMemoryConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { InMemoryInquiryRepository } from "../../src/server/inquiries/repository";
import {
  resetInquiryServiceDependenciesForTests,
  setInquiryServiceDependenciesForTests
} from "../../src/server/inquiries/service";
import { InMemoryAiQualificationRepository } from "../../src/server/ai-enrichment/repository";
import {
  resetAiQualificationServiceDependenciesForTests,
  setAiQualificationServiceDependenciesForTests
} from "../../src/server/ai-enrichment/service";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";
import { AI_QUALIFICATION_CONTRACT_VERSION } from "../../src/server/ai-enrichment/schema";

describe("GET and POST /api/inquiries/[inquiryId]/ai-qualification", () => {
  beforeEach(async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    const dependencies = {
      configRepository,
      inquiryRepository: new InMemoryInquiryRepository(),
      eventRepository: new InMemoryInquiryEventRepository(),
      aiQualificationRepository: new InMemoryAiQualificationRepository()
    };

    setInquiryServiceDependenciesForTests(dependencies);
    setAiQualificationServiceDependenciesForTests(dependencies);
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetAiQualificationServiceDependenciesForTests();
  });

  it("saves and returns the current AI qualification suggestion", async () => {
    const inquiry = await createInquiry();
    const postResponse = await postAiQualification(inquiry.id, validAiQualificationOutput());
    const postBody = await postResponse.json();

    expect(postResponse.status).toBe(200);
    expect(postBody.aiQualification).toMatchObject({
      validationStatus: "accepted",
      primaryCategoryKey: "service_job_request",
      enforcedHumanReviewRequired: false
    });

    const getResponse = await aiQualificationRoute.GET(new Request("http://test.local"), {
      params: Promise.resolve({ inquiryId: inquiry.id })
    });
    const getBody = await getResponse.json();

    expect(getResponse.status).toBe(200);
    expect(getBody.aiQualification.id).toBe(postBody.aiQualification.id);
  });

  it("persists schema rejections while mapping invalid JSON and unknown inquiry safely", async () => {
    const inquiry = await createInquiry();

    const rejectedResponse = await postAiQualification(inquiry.id, {
      ...validAiQualificationOutput(),
      confidenceRationale: " "
    });
    const rejectedBody = await rejectedResponse.json();

    expect(rejectedResponse.status).toBe(200);
    expect(rejectedBody.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed",
      enforcedHumanReviewRequired: true
    });
    expect(rejectedBody.inquiry.status).toBe("Ready for Review");

    const invalidJsonResponse = await aiQualificationRoute.POST(
      new Request("http://test.local/api/inquiries/bad/ai-qualification", {
        method: "POST",
        body: "{"
      }),
      { params: Promise.resolve({ inquiryId: inquiry.id }) }
    );
    expect(invalidJsonResponse.status).toBe(400);

    const missingResponse = await postAiQualification(
      "missing-inquiry",
      validAiQualificationOutput()
    );
    expect(missingResponse.status).toBe(404);
  });

  it("rejects malformed candidateOutput envelopes without persisting a result", async () => {
    const inquiry = await createInquiry();
    const response = await aiQualificationRoute.POST(
      new Request(`http://test.local/api/inquiries/${inquiry.id}/ai-qualification`, {
        method: "POST",
        body: JSON.stringify({ candidateOutput: null })
      }),
      { params: Promise.resolve({ inquiryId: inquiry.id }) }
    );

    expect(response.status).toBe(400);

    const getResponse = await aiQualificationRoute.GET(new Request("http://test.local"), {
      params: Promise.resolve({ inquiryId: inquiry.id })
    });

    expect(getResponse.status).toBe(404);
  });

  it("keeps root inquiry mutations limited to existing GET and POST behavior", async () => {
    expect("PUT" in inquiriesRoute).toBe(false);
  });
});

async function createInquiry() {
  const response = await inquiriesRoute.POST(
    new Request("http://test.local/api/inquiries", {
      method: "POST",
      body: JSON.stringify({
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need help with a service visit"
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

function validAiQualificationOutput() {
  return {
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: ["project_inquiry"],
    extractedFields: [
      {
        fieldKey: "customer_or_organization",
        value: "Acme",
        valueMode: "provided",
        confidence: 0.93,
        sourceText: "Acme needs a service visit",
        rationale: "The customer named the organization."
      },
      {
        fieldKey: "contact_details",
        value: "mara@example.com",
        valueMode: "provided",
        confidence: 0.88,
        sourceText: "mara@example.com",
        rationale: "Email address was present in the message."
      },
      {
        fieldKey: "site_or_location",
        value: "Warehouse 2",
        valueMode: "provided",
        confidence: 0.86,
        sourceText: "Warehouse 2",
        rationale: "The site was present in the message."
      },
      {
        fieldKey: "needs_or_issue_description",
        value: "Inspection",
        valueMode: "provided",
        confidence: 0.85,
        sourceText: "Inspection",
        rationale: "The requested service was present."
      },
      {
        fieldKey: "timeline_or_urgency",
        value: "Next week",
        valueMode: "provided",
        confidence: 0.83,
        sourceText: "next week",
        rationale: "The customer supplied timing."
      },
      {
        fieldKey: "preferred_follow_up_channel",
        value: "Email",
        valueMode: "provided",
        confidence: 0.8,
        sourceText: "mara@example.com",
        rationale: "Email is the only contact method present."
      }
    ],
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
      text: "Route to service operations for review.",
      requiresStaffApproval: true
    }
  };
}
