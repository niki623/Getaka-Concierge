import { describe, expect, it } from "vitest";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import {
  genericOperationsDemoConfig
} from "../configuration/seed-data";
import { createBusinessConfigVersion, seedBusinessConfigurations } from "../configuration/service";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { createInquiryFromCaptureInput } from "../inquiries/service";
import { InMemoryQualificationRepository } from "../qualification/repository";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRepository,
  InquiryEventRecord,
  ListInquiryEventsFilter
} from "../status-audit/types";
import {
  ConfigKeywordFieldExtractionAdapter,
  InquiryFieldExtractionConflictError,
  extractConfiguredFieldsForInquiry,
  mapFieldExtractionCandidateToAiQualificationOutput,
  type InquiryFieldExtractionAdapter,
  type InquiryFieldExtractionCandidate
} from "./field-extraction";
import { InMemoryAiQualificationRepository } from "./repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput
} from "./schema";
import { validateAiQualificationOutputAgainstConfig, validateAndSaveAiQualificationOutput } from "./service";
import type { AiQualificationResultRecord } from "./schema";

describe("field extraction candidate mapping", () => {
  it("preserves accepted classification data while replacing extraction-owned fields", () => {
    const mapped = mapFieldExtractionCandidateToAiQualificationOutput(
      baseAiQualificationResult(),
      {
        extractedFields: completeServiceJobFields(),
        fieldConfidence: 0.88,
        fieldRationale: "Extracted configured service-job fields from bounded inquiry text."
      },
      genericOperationsDemoConfig
    );

    expect(mapped.output).toMatchObject({
      contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      missingFieldKeys: [],
      suggestedRoute: {
        routeTargetKey: "service_operations"
      },
      suggestedNextStep: {
        kind: "internal_note",
        requiresStaffApproval: true
      }
    });
    expect(mapped.output.extractedFields).toHaveLength(6);
    expect(mapped.readiness).toEqual({
      isComplete: true,
      followUpReady: true,
      commitmentReady: true
    });
    expect(
      validateAiQualificationOutputAgainstConfig(mapped.output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: false
    });
  });

  it("stores low-confidence field suggestions without letting them satisfy required coverage", () => {
    const mapped = mapFieldExtractionCandidateToAiQualificationOutput(
      baseAiQualificationResult(),
      {
        extractedFields: completeServiceJobFields().map((field) =>
          field.fieldKey === "timeline_or_urgency"
            ? {
                ...field,
                confidence: 0.61,
                sourceText: "next week",
                rationale: "The timing phrase was vague."
              }
            : field
        ),
        fieldConfidence: 0.71,
        fieldRationale: "Most required fields were present, but one field was weak."
      },
      genericOperationsDemoConfig
    );

    expect(mapped.output.missingFieldKeys).toEqual(["timeline_or_urgency"]);
    expect(mapped.readiness).toEqual({
      isComplete: false,
      followUpReady: true,
      commitmentReady: false
    });
    expect(
      validateAiQualificationOutputAgainstConfig(mapped.output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true,
      reviewReasonKeys: expect.arrayContaining(["missing_required_fields"])
    });
  });

  it("keeps attachment references reference-only and does not infer file contents", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme is planning a project at Warehouse 2 next week. Email mara@example.com. Photos attached.",
      {
        attachmentReferences: [{ type: "photo", label: "site photo" }]
      }
    );
    const adapter = new ConfigKeywordFieldExtractionAdapter();

    const candidate = await adapter.extractFields({
      inquiry,
      businessConfig: genericOperationsDemoConfig,
      businessConfigVersionId: inquiry.businessConfigVersionId,
      primaryCategoryKey: "project_inquiry",
      requiredFieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "current_stage",
        "needs_or_issue_description",
        "timeline_or_urgency",
        "available_documents_or_media",
        "stakeholders_involved",
        "preferred_follow_up_channel"
      ],
      messageText: inquiry.normalizedMessage ?? inquiry.originalMessage,
      sender: {
        name: inquiry.senderName,
        identifier: inquiry.senderIdentifier
      },
      channel: inquiry.channel,
      attachmentReferences: inquiry.attachmentReferences
    });
    const attachmentField = candidate.extractedFields.find(
      (field) => field.fieldKey === "available_documents_or_media"
    );

    expect(attachmentField).toMatchObject({
      valueMode: "provided",
      value: "site photo"
    });
    expect(attachmentField?.rationale?.toLowerCase()).toContain(
      "file contents were not processed"
    );
  });

  it("does not fabricate request fields from the selected category when message evidence is absent", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme at Warehouse 2 next week. Email mara@example.com."
    );
    const adapter = new ConfigKeywordFieldExtractionAdapter();

    const candidate = await adapter.extractFields({
      inquiry,
      businessConfig: genericOperationsDemoConfig,
      businessConfigVersionId: inquiry.businessConfigVersionId,
      primaryCategoryKey: "service_job_request",
      requiredFieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "needs_or_issue_description",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ],
      messageText: inquiry.normalizedMessage ?? inquiry.originalMessage,
      sender: {
        name: inquiry.senderName,
        identifier: inquiry.senderIdentifier
      },
      channel: inquiry.channel,
      attachmentReferences: inquiry.attachmentReferences
    });

    expect(candidate.extractedFields.map((field) => field.fieldKey)).not.toEqual(
      expect.arrayContaining(["needs_or_issue_description", "request_type"])
    );
  });
});

describe("field extraction service", () => {
  it("persists accepted extraction through the AI result path without mutating inquiry status or canonical route data", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs a service visit at Warehouse 2 next week. Email mara@example.com."
    );
    await seedAcceptedClassification(dependencies, inquiry.id);

    const result = await extractConfiguredFieldsForInquiry(
      inquiry.id,
      {
        adapter: fakeExtractionAdapter({
          extractedFields: completeServiceJobFields(),
          fieldConfidence: 0.88,
          fieldRationale: "Extracted service request details from bounded message text."
        })
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });
    const current = await dependencies.aiQualificationRepository.findCurrentByInquiryId(
      inquiry.id
    );

    expect(result.inquiry.status).toBe("New");
    expect(result.aiQualification).toMatchObject({
      id: current?.id,
      validationStatus: "accepted",
      primaryCategoryKey: "service_job_request",
      extractedFields: expect.arrayContaining([
        expect.objectContaining({ fieldKey: "contact_details", value: "mara@example.com" })
      ]),
      missingFieldKeys: [],
      enforcedHumanReviewRequired: false
    });
    expect(result.readiness).toEqual({
      isComplete: true,
      followUpReady: true,
      commitmentReady: true
    });
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect(await dependencies.qualificationRepository.listRouteResults(inquiry.id)).toEqual([]);
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "ai_qualification_validated",
      "ai_qualification_validated"
    ]);
    expect(events.at(-1)?.metadata).toMatchObject({
      missingFieldKeys: [],
      isComplete: true,
      followUpReady: true,
      commitmentReady: true
    });
  });

  it("uses only the newest current AI result and refuses older accepted fallback after a newer rejection", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");
    await seedAcceptedClassification(dependencies, inquiry.id);
    await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: {
          ...acceptedClassificationOutput(),
          primaryCategoryKey: "repair_request"
        }
      },
      dependencies
    );
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(
      inquiry.id
    );

    await expect(
      extractConfiguredFieldsForInquiry(
        inquiry.id,
        {
          adapter: fakeExtractionAdapter({
            extractedFields: completeServiceJobFields(),
            fieldConfidence: 0.9,
            fieldRationale: "Should not use the older accepted result."
          })
        },
        dependencies
      )
    ).rejects.toBeInstanceOf(InquiryFieldExtractionConflictError);
    await expect(
      dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)
    ).resolves.toHaveLength(historyBefore.length);
  });

  it("recomputes extraction review state on rerun instead of carrying forward prior missing-field review", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs a service visit at Warehouse 2 next week. Email mara@example.com."
    );
    await seedAcceptedClassification(dependencies, inquiry.id);

    const incomplete = await extractConfiguredFieldsForInquiry(
      inquiry.id,
      {
        adapter: fakeExtractionAdapter({
          extractedFields: completeServiceJobFields().filter(
            (field) => field.fieldKey !== "timeline_or_urgency"
          ),
          fieldConfidence: 0.88,
          fieldRationale: "The timing field was missing from this extraction pass."
        })
      },
      dependencies
    );
    const complete = await extractConfiguredFieldsForInquiry(
      inquiry.id,
      {
        adapter: fakeExtractionAdapter({
          extractedFields: completeServiceJobFields(),
          fieldConfidence: 0.9,
          fieldRationale: "The rerun extracted every required field."
        })
      },
      dependencies
    );

    expect(incomplete.aiQualification).toMatchObject({
      validationStatus: "accepted",
      aiHumanReviewRequired: true,
      enforcedHumanReviewRequired: true,
      missingFieldKeys: ["timeline_or_urgency"]
    });
    expect(complete.aiQualification).toMatchObject({
      validationStatus: "accepted",
      aiHumanReviewRequired: false,
      enforcedHumanReviewRequired: false,
      missingFieldKeys: []
    });
    expect(complete.readiness).toEqual({
      isComplete: true,
      followUpReady: true,
      commitmentReady: true
    });
  });

  it("keeps estimate requests under human review even when required fields are complete", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs a service visit at Warehouse 2 next week. Email mara@example.com. Please send an estimate."
    );
    await seedAcceptedClassification(dependencies, inquiry.id);

    const result = await extractConfiguredFieldsForInquiry(inquiry.id, {}, dependencies);

    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true,
      reviewReasonKeys: expect.arrayContaining(["commitment_requested"])
    });
    expect(result.aiQualification.riskFlags.map((riskFlag) => riskFlag.riskKey)).toContain(
      "commitment_review"
    );
    expect(result.readiness.commitmentReady).toBe(false);
  });

  it("records the same readiness values in audit metadata that the extraction response returns", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme asked a general question. Email mara@example.com."
    );
    await seedAcceptedClassification(
      dependencies,
      inquiry.id,
      acceptedClassificationOutput({
        primaryCategoryKey: "general_inquiry",
        secondaryTagKeys: [],
        extractedFields: completeGeneralInquiryFields(),
        missingFieldKeys: [],
        suggestedRoute: {
          routeTargetKey: "general_intake",
          reason: "General inquiries route to general intake.",
          confidence: 0.88
        }
      })
    );

    const result = await extractConfiguredFieldsForInquiry(
      inquiry.id,
      {
        adapter: fakeExtractionAdapter({
          extractedFields: completeGeneralInquiryFields(),
          fieldConfidence: 0.88,
          fieldRationale: "General inquiry contact fields were present."
        })
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result.readiness).toEqual({
      isComplete: true,
      followUpReady: true,
      commitmentReady: true
    });
    expect(events.at(-1)?.metadata).toMatchObject(result.readiness);
  });

  it("rechecks the current AI result after adapter work before saving extraction", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs a service visit at Warehouse 2 next week. Email mara@example.com."
    );
    await seedAcceptedClassification(dependencies, inquiry.id);
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(
      inquiry.id
    );

    await expect(
      extractConfiguredFieldsForInquiry(
        inquiry.id,
        {
          adapter: {
            extractFields: async () => {
              await validateAndSaveAiQualificationOutput(
                {
                  inquiryId: inquiry.id,
                  candidateOutput: acceptedClassificationOutput({
                    primaryCategoryKey: "general_inquiry",
                    secondaryTagKeys: [],
                    missingFieldKeys: [],
                    suggestedRoute: {
                      routeTargetKey: "general_intake",
                      reason: "Concurrent classification changed the current result.",
                      confidence: 0.88
                    }
                  }),
                  candidateSource: "test_fixture"
                },
                dependencies
              );

              return {
                extractedFields: completeServiceJobFields(),
                fieldConfidence: 0.9,
                fieldRationale: "This extraction is based on a stale current result."
              };
            }
          }
        },
        dependencies
      )
    ).rejects.toThrow("current AI result changed");
    await expect(
      dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)
    ).resolves.toHaveLength(historyBefore.length + 1);
  });

  it("binds extraction to the inquiry snapshot rather than active/default config drift", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Niki needs AC repair at a condo next week. Email niki@example.com.",
      {
        businessConfigKey: "home-services-demo",
        businessConfigVersion: "1.0.0"
      }
    );
    await seedAcceptedClassification(
      dependencies,
      inquiry.id,
      acceptedClassificationOutput({
        primaryCategoryKey: "repair_request",
        secondaryTagKeys: [],
        extractedFields: [
          ...completeHomeRepairFields(),
          field("equipment_or_area", "AC", "AC repair", "The equipment was present.")
        ],
        missingFieldKeys: [],
        suggestedRoute: {
          routeTargetKey: "dispatch_queue",
          reason: "Home-service repair requests route to dispatch.",
          confidence: 0.9
        }
      })
    );
    await createBusinessConfigVersion({
      ...genericOperationsDemoConfig,
      businessConfigVersion: "1.1.0",
      isActive: true,
      isDefault: true
    }, dependencies.configRepository);

    const result = await extractConfiguredFieldsForInquiry(
      inquiry.id,
      {
        adapter: fakeExtractionAdapter({
          extractedFields: [
            ...completeHomeRepairFields(),
            {
              fieldKey: "equipment_or_area",
              value: "AC",
              valueMode: "provided",
              confidence: 0.9,
              sourceText: "AC repair",
              rationale: "The message names the equipment needing repair."
            }
          ],
          fieldConfidence: 0.86,
          fieldRationale: "Extracted home-service repair fields from the inquiry snapshot."
        })
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      businessConfigKey: "home-services-demo",
      businessConfigVersion: "1.0.0",
      primaryCategoryKey: "repair_request",
      suggestedRoute: {
        routeTargetKey: "dispatch_queue"
      }
    });
    expect(result.aiQualification.extractedFields.map((field) => field.fieldKey)).toContain(
      "equipment_or_area"
    );
  });

  it("rolls back the AI result when extraction event persistence fails", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");
    await seedAcceptedClassification(dependencies, inquiry.id);
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(
      inquiry.id
    );

    await expect(
      extractConfiguredFieldsForInquiry(
        inquiry.id,
        {
          adapter: fakeExtractionAdapter({
            extractedFields: completeServiceJobFields(),
            fieldConfidence: 0.9,
            fieldRationale: "This result should roll back when audit fails."
          })
        },
        {
          ...dependencies,
          eventRepository: new FailingEventRepository(dependencies.eventRepository)
        }
      )
    ).rejects.toThrow("audit failed");

    await expect(
      dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)
    ).resolves.toHaveLength(historyBefore.length);
  });
});

type FieldExtractionTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InMemoryInquiryEventRepository;
  qualificationRepository: InMemoryQualificationRepository;
  aiQualificationRepository: InMemoryAiQualificationRepository;
};

async function createDependencies(): Promise<FieldExtractionTestDependencies> {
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
  dependencies: FieldExtractionTestDependencies,
  originalMessage: string,
  overrides: {
    businessConfigKey?: string;
    businessConfigVersion?: string;
    attachmentReferences?: Array<{ type: "photo" | "document"; label?: string }>;
  } = {}
) {
  const result = await createInquiryFromCaptureInput(
    {
      source: "manual_entry",
      channel: "demo",
      senderName: "Mara",
      originalMessage,
      ...overrides
    },
    dependencies
  );

  return result.inquiry;
}

async function seedAcceptedClassification(
  dependencies: FieldExtractionTestDependencies,
  inquiryId: string,
  output: AiQualificationOutput = acceptedClassificationOutput()
) {
  return validateAndSaveAiQualificationOutput(
    {
      inquiryId,
      candidateOutput: output,
      candidateSource: "test_fixture"
    },
    dependencies
  );
}

function fakeExtractionAdapter(
  candidate: InquiryFieldExtractionCandidate
): InquiryFieldExtractionAdapter {
  return {
    extractFields: async () => candidate
  };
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

function completeHomeRepairFields() {
  return [
    field("customer_or_organization", "Niki", "Niki", "The customer name was present."),
    field("contact_details", "niki@example.com", "niki@example.com", "Email address was present."),
    field("site_or_location", "condo", "condo", "The property location/context was present."),
    field("needs_or_issue_description", "repair", "repair", "The issue was present."),
    field("timeline_or_urgency", "next week", "next week", "The timing was present."),
    field("preferred_follow_up_channel", "Email", "niki@example.com", "Email is the present channel.")
  ];
}

function completeGeneralInquiryFields() {
  return [
    field("customer_or_organization", "Acme", "Acme", "The customer name was present."),
    field("contact_details", "mara@example.com", "mara@example.com", "Email address was present."),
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

function acceptedClassificationOutput(
  overrides: Partial<AiQualificationOutput> = {}
): AiQualificationOutput {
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
    },
    ...overrides
  };
}

function baseAiQualificationResult(
  overrides: Partial<AiQualificationResultRecord> = {}
): AiQualificationResultRecord {
  return {
    id: "ai-qualification-base",
    inquiryId: "inquiry-1",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    validationStatus: "accepted",
    aiHumanReviewRequired: false,
    enforcedHumanReviewRequired: false,
    failureReason: null,
    validationIssues: [],
    reviewReasonKeys: [],
    candidateSource: "test_fixture",
    actorType: "system",
    actorId: "classification-test",
    actorLabel: "Classification test",
    createdAt: new Date("2026-06-19T00:00:00.000Z"),
    updatedAt: new Date("2026-06-19T00:00:00.000Z"),
    ...acceptedClassificationOutput(),
    ...overrides
  };
}
