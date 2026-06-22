import { describe, expect, it } from "vitest";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import {
  genericOperationsDemoConfig,
  homeServicesDemoConfig
} from "../configuration/seed-data";
import {
  createBusinessConfigVersion,
  seedBusinessConfigurations
} from "../configuration/service";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { createInquiryFromCaptureInput } from "../inquiries/service";
import { InMemoryQualificationRepository } from "../qualification/repository";
import { saveManualQualification } from "../qualification/service";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import { InMemoryAiQualificationRepository } from "./repository";
import {
  ConfigKeywordClassificationAdapter,
  InquiryClassificationConflictError,
  buildClassificationVocabulary,
  classifyInquiryUsingConfig,
  type InquiryClassificationAdapter,
  type InquiryClassificationCandidate
} from "./classification";

describe("config-bound inquiry classification", () => {
  it("keeps the deterministic adapter bound to the supplied configuration vocabulary", async () => {
    const dependencies = await createDependencies();
    const genericInquiry = await createInquiry(
      dependencies,
      "Need a service visit next week"
    );
    const homeInquiry = await createInquiry(
      dependencies,
      "Need someone to repair our AC today",
      {
        businessConfigKey: "home-services-demo",
        businessConfigVersion: "1.0.0"
      }
    );
    const adapter = new ConfigKeywordClassificationAdapter();

    await expect(
      adapter.classify({
        inquiry: genericInquiry,
        businessConfig: genericOperationsDemoConfig,
        businessConfigVersionId: genericInquiry.businessConfigVersionId,
        messageText: genericInquiry.normalizedMessage ?? genericInquiry.originalMessage,
        vocabulary: buildClassificationVocabulary(genericOperationsDemoConfig)
      })
    ).resolves.toMatchObject({
      primaryCategoryKey: "service_job_request"
    });
    await expect(
      adapter.classify({
        inquiry: homeInquiry,
        businessConfig: homeServicesDemoConfig,
        businessConfigVersionId: homeInquiry.businessConfigVersionId,
        messageText: homeInquiry.normalizedMessage ?? homeInquiry.originalMessage,
        vocabulary: buildClassificationVocabulary(homeServicesDemoConfig)
      })
    ).resolves.toMatchObject({
      primaryCategoryKey: "repair_request"
    });
  });

  it("infers review reasons from configured escalation triggers", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Can your team handle a technical decision requested for this installation?"
    );
    const adapter = new ConfigKeywordClassificationAdapter();

    await expect(
      adapter.classify({
        inquiry,
        businessConfig: genericOperationsDemoConfig,
        businessConfigVersionId: inquiry.businessConfigVersionId,
        messageText: inquiry.normalizedMessage ?? inquiry.originalMessage,
        vocabulary: buildClassificationVocabulary(genericOperationsDemoConfig)
      })
    ).resolves.toMatchObject({
      reviewRequired: true,
      reviewReasonKeys: expect.arrayContaining(["commitment_review"])
    });
  });

  it("persists accepted classification as an AI suggestion without mutating canonical qualification or route data", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");
    await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        actorType: "staff",
        actorId: "demo-staff"
      },
      dependencies
    );
    const canonicalBefore = await dependencies.qualificationRepository.findByInquiryId(
      inquiry.id
    );

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "service_job_request",
          secondaryTagKeys: ["project_inquiry"],
          confidence: 0.91,
          rationale: "The message clearly asks for a service visit.",
          reviewRequired: false
        })
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      confidence: 0.91,
      confidenceRationale: "The message clearly asks for a service visit.",
      suggestedRoute: {
        routeTargetKey: "service_operations"
      },
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      enforcedHumanReviewRequired: true
    });
    expect(result.aiQualification.extractedFields).toEqual([]);
    expect(result.aiQualification.missingFieldKeys).toEqual([
      "customer_or_organization",
      "contact_details",
      "site_or_location",
      "needs_or_issue_description",
      "timeline_or_urgency",
      "preferred_follow_up_channel"
    ]);
    expect(result.inquiry.status).toBe("Ready for Review");
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toEqual(
      canonicalBefore
    );
    expect(await dependencies.qualificationRepository.listRouteResults(inquiry.id)).toHaveLength(1);
  });

  it("loads the inquiry snapshot instead of the later active/default config version", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    await createBusinessConfigVersion(
      {
        ...genericOperationsDemoConfig,
        businessConfigVersion: "1.1.0",
        isActive: true,
        isDefault: true,
        routingRules: genericOperationsDemoConfig.routingRules.map((rule) =>
          rule.categoryKey === "service_job_request"
            ? { ...rule, routeTargetKey: "sales_intake" }
            : rule
        )
      },
      dependencies.configRepository
    );

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "service_job_request",
          secondaryTagKeys: [],
          confidence: 0.9,
          rationale: "The message still belongs to the captured snapshot.",
          reviewRequired: false
        })
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigVersion: "1.0.0",
      suggestedRoute: {
        routeTargetKey: "service_operations"
      }
    });
  });

  it("persists wrong-config classifier vocabulary as a bounded rejected result", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "repair_request",
          secondaryTagKeys: [],
          confidence: 0.91,
          rationale: "Adapter returned home-service vocabulary for a generic inquiry.",
          reviewRequired: false,
          suggestedRoute: {
            routeTargetKey: "dispatch_queue",
            rationale: "Wrong config route target."
          }
        })
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: null,
      suggestedRoute: null
    });
    expect(result.aiQualification.validationIssues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(["primaryCategoryKey", "suggestedRoute.routeTargetKey"])
    );
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
  });

  it("persists adapter failures as bounded rejected classification results", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: throwingAdapter(new Error("Adapter unavailable."))
      },
      dependencies
    );

    expect(result.inquiry.status).toBe("Ready for Review");
    expect(result.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: null,
      suggestedRoute: null
    });
    expect(result.aiQualification.validationIssues.map((issue) => issue.path)).toContain(
      "primaryCategoryKey"
    );
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
  });

  it("persists malformed adapter candidates as bounded rejected classification results", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter(null as unknown as InquiryClassificationCandidate)
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed",
      enforcedHumanReviewRequired: true
    });
    expect(result.inquiry.status).toBe("Ready for Review");
  });

  it("enforces human escalation semantics for low-confidence no-fit classification", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "I need help");

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "general_inquiry",
          secondaryTagKeys: [],
          confidence: 0.49,
          rationale: "The message is too vague for a confident category.",
          reviewRequired: false
        })
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      primaryCategoryKey: "human_escalation",
      suggestedRoute: {
        routeTargetKey: "staff_review"
      },
      enforcedHumanReviewRequired: true
    });
    expect(result.validation).toMatchObject({
      validationStatus: "accepted",
      reviewReasonKeys: expect.arrayContaining([
        "human_escalation",
        "human_escalation_below_confidence"
      ])
    });
  });

  it("rejects duplicate secondary tags through the AI qualification validation path", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "service_job_request",
          secondaryTagKeys: ["project_inquiry", "project_inquiry"],
          confidence: 0.91,
          rationale: "Adapter returned a duplicate secondary tag.",
          reviewRequired: false
        })
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed",
      enforcedHumanReviewRequired: true
    });
  });

  it("creates a historical AI result for every classification rerun and returns the newest current result", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const first = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "service_job_request",
          secondaryTagKeys: [],
          confidence: 0.86,
          rationale: "First classification run.",
          reviewRequired: false
        })
      },
      dependencies
    );
    const second = await classifyInquiryUsingConfig(
      inquiry.id,
      {
        adapter: fakeAdapter({
          primaryCategoryKey: "project_inquiry",
          secondaryTagKeys: [],
          confidence: 0.88,
          rationale: "Second classification run.",
          reviewRequired: false
        })
      },
      dependencies
    );
    const history = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);
    const current = await dependencies.aiQualificationRepository.findCurrentByInquiryId(
      inquiry.id
    );

    expect(history).toHaveLength(2);
    expect(history.map((result) => result.id)).toEqual([
      first.aiQualification.id,
      second.aiQualification.id
    ]);
    expect(current?.id).toBe(second.aiQualification.id);
    expect(history[0].confidenceRationale).toBe("First classification run.");
    expect(history[1].confidenceRationale).toBe("Second classification run.");
  });

  it("rejects classification when the inquiry config snapshot cannot resolve exactly", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    await expect(
      classifyInquiryUsingConfig(
        inquiry.id,
        {
          adapter: fakeAdapter({
            primaryCategoryKey: "service_job_request",
            secondaryTagKeys: [],
            confidence: 0.9,
            rationale: "Should not run with mismatched config id.",
            reviewRequired: false
          })
        },
        {
          ...dependencies,
          configRepository: withMismatchedVersionId(dependencies.configRepository)
        }
      )
    ).rejects.toBeInstanceOf(InquiryClassificationConflictError);
    expect(await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)).toEqual([]);
  });
});

type ClassificationTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InMemoryInquiryEventRepository;
  qualificationRepository: InMemoryQualificationRepository;
  aiQualificationRepository: InMemoryAiQualificationRepository;
};

async function createDependencies(): Promise<ClassificationTestDependencies> {
  const configRepository = new InMemoryConfigurationRepository();
  await seedBusinessConfigurations(configRepository);

  return {
    configRepository,
    inquiryRepository: new InMemoryInquiryRepository(),
    eventRepository: new InMemoryInquiryEventRepository(),
    qualificationRepository: new InMemoryQualificationRepository(),
    aiQualificationRepository: new InMemoryAiQualificationRepository()
  };
}

async function createInquiry(
  dependencies: ClassificationTestDependencies,
  originalMessage: string,
  configReference: { businessConfigKey: string; businessConfigVersion: string } | null = null
) {
  const result = await createInquiryFromCaptureInput(
    {
      source: "manual_entry",
      channel: "demo",
      senderName: "Mara",
      originalMessage,
      ...(configReference ?? {})
    },
    dependencies
  );

  return result.inquiry;
}

function fakeAdapter(candidate: InquiryClassificationCandidate): InquiryClassificationAdapter {
  return {
    classify: async () => candidate
  };
}

function throwingAdapter(error: Error): InquiryClassificationAdapter {
  return {
    classify: async () => {
      throw error;
    }
  };
}

function completeServiceJobFields() {
  return [
    { fieldKey: "customer_or_organization", value: "Acme" },
    { fieldKey: "contact_details", value: "mara@example.com" },
    { fieldKey: "site_or_location", value: "Warehouse 2" },
    { fieldKey: "needs_or_issue_description", value: "Inspection" },
    { fieldKey: "timeline_or_urgency", value: "Next week" },
    { fieldKey: "preferred_follow_up_channel", value: "Email" }
  ];
}

function withMismatchedVersionId(repository: InMemoryConfigurationRepository) {
  return {
    listVersions: () => repository.listVersions(),
    createVersion: repository.createVersion.bind(repository),
    ensureVersionState: repository.ensureVersionState.bind(repository),
    getVersion: async (...args: Parameters<InMemoryConfigurationRepository["getVersion"]>) => {
      const version = await repository.getVersion(...args);

      return version ? { ...version, id: `${version.id}-mismatch` } : null;
    }
  };
}
