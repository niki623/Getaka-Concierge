import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as classificationRoute from "../../src/app/api/inquiries/[inquiryId]/classification/route";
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
import {
  resetInquiryClassificationServiceDependenciesForTests,
  setInquiryClassificationServiceDependenciesForTests,
  type InquiryClassificationAdapter,
  type InquiryClassificationCandidate
} from "../../src/server/ai-enrichment/classification";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";

describe("POST /api/inquiries/[inquiryId]/classification", () => {
  let dependencies: ClassificationRouteTestDependencies;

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
    setInquiryClassificationServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeAdapter({
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: ["project_inquiry"],
        confidence: 0.91,
        rationale: "The message clearly asks for a service visit.",
        reviewRequired: false
      })
    });
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetAiQualificationServiceDependenciesForTests();
    resetInquiryClassificationServiceDependenciesForTests();
  });

  it("runs classification and returns a compact saved-candidate summary", async () => {
    const inquiry = await createInquiry("Need a service visit next week");
    const response = await postClassification(inquiry.id, {});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.classification).toMatchObject({
      resultId: body.aiQualification.id,
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      confidence: 0.91,
      confidenceRationale: "The message clearly asks for a service visit.",
      suggestedRouteTargetKey: "service_operations",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      currentInquiryStatus: "Ready for Review"
    });
  });

  it("maps unknown inquiry, malformed JSON, and non-object request bodies safely", async () => {
    const missingResponse = await postClassification("missing-inquiry", {});
    expect(missingResponse.status).toBe(404);

    const invalidJsonResponse = await classificationRoute.POST(
      new Request("http://test.local/api/inquiries/missing/classification", {
        method: "POST",
        body: "{"
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(invalidJsonResponse.status).toBe(400);

    const nonObjectResponse = await classificationRoute.POST(
      new Request("http://test.local/api/inquiries/missing/classification", {
        method: "POST",
        body: JSON.stringify(null)
      }),
      { params: Promise.resolve({ inquiryId: "missing-inquiry" }) }
    );
    expect(nonObjectResponse.status).toBe(400);
  });

  it("returns config conflicts without persisting a misleading candidate", async () => {
    const inquiry = await createInquiry("Need a service visit next week");

    setInquiryClassificationServiceDependenciesForTests({
      ...dependencies,
      configRepository: {
        listVersions: () => dependencies.configRepository.listVersions(),
        createVersion: dependencies.configRepository.createVersion.bind(
          dependencies.configRepository
        ),
        ensureVersionState: dependencies.configRepository.ensureVersionState.bind(
          dependencies.configRepository
        ),
        getVersion: async (...args: Parameters<InMemoryConfigurationRepository["getVersion"]>) => {
          const version = await dependencies.configRepository.getVersion(...args);

          return version ? { ...version, id: `${version.id}-mismatch` } : null;
        }
      },
      adapter: fakeAdapter({
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: [],
        confidence: 0.91,
        rationale: "Should not be persisted with a mismatched config id.",
        reviewRequired: false
      })
    });

    const response = await postClassification(inquiry.id, {});

    expect(response.status).toBe(409);
    expect(await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)).toEqual([]);
  });

  it("persists wrong vocabulary and invalid adapter output as rejected AI results", async () => {
    const inquiry = await createInquiry("Need a service visit next week");

    setInquiryClassificationServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeAdapter({
        primaryCategoryKey: "repair_request",
        secondaryTagKeys: [],
        confidence: 0.91,
        rationale: "Adapter returned a category from another config.",
        reviewRequired: false,
        suggestedRoute: {
          routeTargetKey: "dispatch_queue",
          rationale: "Wrong route target."
        }
      })
    });
    const wrongVocabularyResponse = await postClassification(inquiry.id, {});
    const wrongVocabularyBody = await wrongVocabularyResponse.json();

    expect(wrongVocabularyResponse.status).toBe(200);
    expect(wrongVocabularyBody.classification).toMatchObject({
      validationStatus: "rejected",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: null,
      suggestedRouteTargetKey: null
    });

    setInquiryClassificationServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeAdapter({
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: [],
        confidence: 1.2,
        rationale: "Invalid confidence should be persisted as a rejection.",
        reviewRequired: false
      } as InquiryClassificationCandidate)
    });
    const invalidConfidenceResponse = await postClassification(inquiry.id, {});
    const invalidConfidenceBody = await invalidConfidenceResponse.json();

    expect(invalidConfidenceResponse.status).toBe(200);
    expect(invalidConfidenceBody.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "invalid_confidence"
    });
  });

  it("returns low-confidence human escalation semantics without confirming a route", async () => {
    const inquiry = await createInquiry("I need help");

    setInquiryClassificationServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeAdapter({
        primaryCategoryKey: "general_inquiry",
        secondaryTagKeys: [],
        confidence: 0.49,
        rationale: "The message is too vague for confident classification.",
        reviewRequired: false
      })
    });
    const response = await postClassification(inquiry.id, {});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.classification).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: "human_escalation",
      suggestedRouteTargetKey: "staff_review",
      currentInquiryStatus: "Ready for Review"
    });
  });

  it("creates a new historical result on rerun and keeps the newest as current", async () => {
    const inquiry = await createInquiry("Need a service visit next week");
    const firstResponse = await postClassification(inquiry.id, {});
    const firstBody = await firstResponse.json();

    setInquiryClassificationServiceDependenciesForTests({
      ...dependencies,
      adapter: fakeAdapter({
        primaryCategoryKey: "project_inquiry",
        secondaryTagKeys: [],
        confidence: 0.88,
        rationale: "Second route run.",
        reviewRequired: false
      })
    });
    const secondResponse = await postClassification(inquiry.id, {});
    const secondBody = await secondResponse.json();
    const history = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);
    const current = await dependencies.aiQualificationRepository.findCurrentByInquiryId(
      inquiry.id
    );

    expect(firstResponse.status).toBe(200);
    expect(secondResponse.status).toBe(200);
    expect(history).toHaveLength(2);
    expect(history.map((result) => result.id)).toEqual([
      firstBody.aiQualification.id,
      secondBody.aiQualification.id
    ]);
    expect(current?.id).toBe(secondBody.aiQualification.id);
  });

  it("keeps root inquiry mutations limited to existing GET and POST behavior", async () => {
    expect("PUT" in inquiriesRoute).toBe(false);
  });
});

type ClassificationRouteTestDependencies = {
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

function postClassification(inquiryId: string, body: Record<string, unknown>) {
  return classificationRoute.POST(
    new Request(`http://test.local/api/inquiries/${inquiryId}/classification`, {
      method: "POST",
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

function fakeAdapter(candidate: InquiryClassificationCandidate): InquiryClassificationAdapter {
  return {
    classify: async () => candidate
  };
}
