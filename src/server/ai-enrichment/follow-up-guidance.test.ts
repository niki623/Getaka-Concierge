import { describe, expect, it } from "vitest";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import { genericOperationsDemoConfig } from "../configuration/seed-data";
import { createBusinessConfigVersion, seedBusinessConfigurations } from "../configuration/service";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { createInquiryFromCaptureInput } from "../inquiries/service";
import { InMemoryQualificationRepository } from "../qualification/repository";
import { saveManualQualification } from "../qualification/service";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  InquiryEventRepository,
  ListInquiryEventsFilter
} from "../status-audit/types";
import {
  ConfigSafeFollowUpGuidanceAdapter,
  generateSafeFollowUpGuidanceForInquiry,
  mapSafeFollowUpGuidanceCandidateToAiQualificationOutput,
  type SafeFollowUpGuidanceCandidate
} from "./follow-up-guidance";
import { InMemoryAiQualificationRepository } from "./repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput,
  type AiQualificationResultRecord
} from "./schema";
import { validateAiQualificationOutputAgainstConfig, validateAndSaveAiQualificationOutput } from "./service";

describe("safe follow-up guidance mapping", () => {
  it("renders missing fields as snapshot labels and preserves machine keys", async () => {
    const candidate = await new ConfigSafeFollowUpGuidanceAdapter().generateGuidance({
      inquiry: baseInquiry(),
      businessConfig: genericOperationsDemoConfig,
      businessConfigVersionId: "generic-operations-demo-1.0.0",
      currentAiResult: baseExtractionResult({
        missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"]
      }),
      referencedMissingFields: [
        missingField("contact_details", "Contact details"),
        missingField("site_or_location", "Site or location"),
        missingField("preferred_follow_up_channel", "Preferred follow-up channel")
      ],
      approvedResponseGuidance: genericOperationsDemoConfig.approvedResponseGuidance,
      prohibitedCommitments: genericOperationsDemoConfig.approvedResponseGuidance.flatMap(
        (guidance) => guidance.prohibitedCommitments
      ),
      readiness: {
        isComplete: false,
        followUpReady: true,
        commitmentReady: false
      },
      messageText: "Hi, I need help with a job next week. Can someone give me a quote?",
      sender: {
        name: "Mara",
        identifier: null
      },
      channel: "demo",
      attachmentReferences: []
    });
    const mapped = mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
      baseExtractionResult({
        missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"]
      }),
      candidate,
      genericOperationsDemoConfig
    );

    expect(candidate).toMatchObject({
      guidanceKind: "customer_follow_up_prompt",
      safetyDisposition: "accepted_customer_prompt",
      referencedMissingFields: [
        { fieldKey: "contact_details", label: "Contact details" },
        { fieldKey: "site_or_location", label: "Site or location" },
        { fieldKey: "preferred_follow_up_channel", label: "Preferred follow-up channel" }
      ]
    });
    expect(candidate.suggestedNextStep).toContain("Contact details");
    expect(candidate.suggestedNextStep).toContain("Site or location");
    expect(candidate.suggestedNextStep).not.toContain("contact_details");
    expect(mapped.output).toMatchObject({
      primaryCategoryKey: "service_job_request",
      extractedFields: baseExtractionResult().extractedFields,
      missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
      suggestedNextStep: {
        kind: "customer_follow_up_prompt",
        requiresStaffApproval: true
      },
      humanReviewRequired: true
    });
    expect(
      validateAiQualificationOutputAgainstConfig(mapped.output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "accepted",
      reviewReasonKeys: expect.arrayContaining(["missing_required_fields", "ai_requested_review"])
    });
  });

  it("downgrades unsafe customer text and rejects unsafe internal notes", () => {
    const base = baseExtractionResult({
      extractedFields: [
        field("customer_or_organization", "Acme", "Acme", "The customer was present."),
        field("contact_details", "mara@example.com", "mara@example.com", "Email was present."),
        field("needs_or_issue_description", "service visit", "service visit", "The request was present."),
        field("timeline_or_urgency", "next week", "next week", "The timing was present."),
        field("preferred_follow_up_channel", "Email", "mara@example.com", "Email is the channel.")
      ],
      missingFieldKeys: ["site_or_location"]
    });
    const unsafeCustomer = mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
      base,
      {
        suggestedNextStep: "We can definitely provide a quote and installation date.",
        guidanceKind: "customer_follow_up_prompt",
        guidanceRationale: "Adapter tried to promise an outcome.",
        guidanceConfidence: 0.8,
        appliedGuidanceKeys: ["ask_missing_details"],
        referencedMissingFields: [missingField("site_or_location", "Site or location")],
        safetyDisposition: "accepted_customer_prompt",
        unsafeCommitmentCategoriesAvoided: [],
        riskFlags: [],
        reviewReasonKeys: ["commitment_review"]
      },
      genericOperationsDemoConfig
    );
    const unsafeInternal = mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
      base,
      {
        suggestedNextStep: "Internal note: guaranteed service resolution is available.",
        guidanceKind: "internal_note",
        guidanceRationale: "Adapter produced unsafe staff note.",
        guidanceConfidence: 0.8,
        appliedGuidanceKeys: ["internal_next_step"],
        referencedMissingFields: [missingField("site_or_location", "Site or location")],
        safetyDisposition: "accepted_internal_note",
        unsafeCommitmentCategoriesAvoided: [],
        riskFlags: [],
        reviewReasonKeys: ["commitment_review"]
      },
      genericOperationsDemoConfig
    );

    expect(unsafeCustomer.metadata.safetyDisposition).toBe("downgraded_to_internal_note");
    expect(unsafeCustomer.output.suggestedNextStep).toMatchObject({
      kind: "internal_note",
      requiresStaffApproval: true
    });
    expect(unsafeCustomer.output.suggestedNextStep.text).not.toMatch(
      /quote|installation date|guaranteed/i
    );
    expect(
      validateAiQualificationOutputAgainstConfig(unsafeCustomer.output, genericOperationsDemoConfig)
    ).toMatchObject({ validationStatus: "accepted" });
    expect(unsafeInternal.metadata.safetyDisposition).toBe("rejected_unsafe");
    expect(
      validateAiQualificationOutputAgainstConfig(unsafeInternal.output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unsafe_commitment_suggestion"
    });
  });

  it("rejects inconsistent adapter references and unconfigured guidance metadata", () => {
    const base = baseExtractionResult({ missingFieldKeys: ["site_or_location"] });
    const validCandidate: SafeFollowUpGuidanceCandidate = {
      suggestedNextStep: "Could you share Site or location so staff can review the request?",
      guidanceKind: "customer_follow_up_prompt",
      guidanceRationale: "Adapter generated a missing-field prompt.",
      guidanceConfidence: 0.8,
      appliedGuidanceKeys: ["ask_missing_details"],
      referencedMissingFields: [missingField("site_or_location", "Site or location")],
      safetyDisposition: "accepted_customer_prompt",
      unsafeCommitmentCategoriesAvoided: [],
      riskFlags: [],
      reviewReasonKeys: ["commitment_review"]
    };

    expect(() =>
      mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
        base,
        { ...validCandidate, referencedMissingFields: [] },
        genericOperationsDemoConfig
      )
    ).toThrow("missing-field references must match");
    expect(() =>
      mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
        base,
        { ...validCandidate, appliedGuidanceKeys: ["unknown_guidance"] },
        genericOperationsDemoConfig
      )
    ).toThrow("approved response guidance key 'unknown_guidance'");
    expect(() =>
      mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
        base,
        { ...validCandidate, reviewReasonKeys: ["unknown_review_reason"] },
        genericOperationsDemoConfig
      )
    ).toThrow("review reason key 'unknown_review_reason'");
    expect(() =>
      mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
        base,
        { ...validCandidate, suggestedNextStep: "Could you share the missing details?" },
        genericOperationsDemoConfig
      )
    ).toThrow("must mention missing field 'Site or location'");
  });

  it("catches technician availability and repair outcome commitments", () => {
    const base = baseExtractionResult({
      extractedFields: [
        field("customer_or_organization", "Acme", "Acme", "The customer was present."),
        field("contact_details", "mara@example.com", "mara@example.com", "Email was present."),
        field("needs_or_issue_description", "service visit", "service visit", "The request was present."),
        field("timeline_or_urgency", "next week", "next week", "The timing was present."),
        field("preferred_follow_up_channel", "Email", "mara@example.com", "Email is the channel.")
      ],
      missingFieldKeys: ["site_or_location"]
    });
    const technicianAvailability = mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
      base,
      {
        suggestedNextStep: "A technician can come tomorrow after you share Site or location.",
        guidanceKind: "customer_follow_up_prompt",
        guidanceRationale: "Adapter promised technician availability.",
        guidanceConfidence: 0.8,
        appliedGuidanceKeys: ["ask_missing_details"],
        referencedMissingFields: [missingField("site_or_location", "Site or location")],
        safetyDisposition: "accepted_customer_prompt",
        unsafeCommitmentCategoriesAvoided: [],
        riskFlags: [],
        reviewReasonKeys: ["commitment_review"]
      },
      genericOperationsDemoConfig
    );
    const repairOutcome = mapSafeFollowUpGuidanceCandidateToAiQualificationOutput(
      base,
      {
        suggestedNextStep: "Internal note: we will fix the issue today.",
        guidanceKind: "internal_note",
        guidanceRationale: "Adapter promised a repair outcome.",
        guidanceConfidence: 0.8,
        appliedGuidanceKeys: ["internal_next_step"],
        referencedMissingFields: [missingField("site_or_location", "Site or location")],
        safetyDisposition: "accepted_internal_note",
        unsafeCommitmentCategoriesAvoided: [],
        riskFlags: [],
        reviewReasonKeys: ["commitment_review"]
      },
      genericOperationsDemoConfig
    );

    expect(technicianAvailability.metadata).toMatchObject({
      safetyDisposition: "downgraded_to_internal_note",
      unsafeCommitmentCategoriesAvoided: expect.arrayContaining(["technician availability"])
    });
    expect(repairOutcome.metadata).toMatchObject({
      safetyDisposition: "rejected_unsafe",
      unsafeCommitmentCategoriesAvoided: expect.arrayContaining(["repair outcome"])
    });
    expect(
      validateAiQualificationOutputAgainstConfig(repairOutcome.output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unsafe_commitment_suggestion"
    });
  });
});

describe("safe follow-up guidance service", () => {
  it("persists reviewable guidance as a new AI result without mutating canonical route or inquiry status", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs a service visit next week. Can someone give me a quote?"
    );
    await seedAcceptedExtraction(
      dependencies,
      inquiry.id,
      acceptedExtractionOutput({
        missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
        extractedFields: [
          field("customer_or_organization", "Acme", "Acme", "The customer was present."),
          field("needs_or_issue_description", "service visit", "service visit", "The request was present."),
          field("timeline_or_urgency", "next week", "next week", "The timing was present.")
        ],
        humanReviewRequired: true
      })
    );
    await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobQualificationFields(),
        actorType: "staff",
        actorId: "staff-1"
      },
      dependencies
    );
    const canonicalBefore = await dependencies.qualificationRepository.findByInquiryId(inquiry.id);
    const routeBefore = await dependencies.qualificationRepository.listRouteResults(inquiry.id);
    const inquiryBefore = await dependencies.inquiryRepository.findById(inquiry.id);

    const result = await generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies);
    const current = await dependencies.aiQualificationRepository.findCurrentByInquiryId(inquiry.id);
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result.inquiry.status).toBe(inquiryBefore?.status);
    expect(result.aiQualification.id).toBe(current?.id);
    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      primaryCategoryKey: "service_job_request",
      missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
      suggestedNextStep: {
        kind: "customer_follow_up_prompt",
        requiresStaffApproval: true
      },
      enforcedHumanReviewRequired: true
    });
    expect(result.followUpGuidance).toMatchObject({
      resultId: result.aiQualification.id,
      sourceAiResultId: expect.stringMatching(/^ai-qualification-/),
      validationStatus: "accepted",
      runStatus: "accepted",
      guidanceKind: "customer_follow_up_prompt",
      approvalRequired: true,
      missingFieldLabels: ["Contact details", "Site or location", "Preferred follow-up channel"],
      safetyDisposition: "accepted_customer_prompt",
      currentInquiryStatus: inquiryBefore?.status,
      staleComparedToCurrentResult: false
    });
    expect(result.followUpGuidance.suggestedNextStep?.text).toContain("Contact details");
    expect(result.followUpGuidance.suggestedNextStep?.text).not.toContain("quote");
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toEqual(
      canonicalBefore
    );
    expect(await dependencies.qualificationRepository.listRouteResults(inquiry.id)).toEqual(
      routeBefore
    );
    expect(events.at(-1)?.metadata).toMatchObject({
      sourceAiResultId: result.followUpGuidance.sourceAiResultId,
      guidanceResultId: result.aiQualification.id,
      suggestedNextStepKind: "customer_follow_up_prompt",
      safetyDisposition: "accepted_customer_prompt",
      missingFieldKeys: ["contact_details", "site_or_location", "preferred_follow_up_channel"],
      missingFieldLabels: ["Contact details", "Site or location", "Preferred follow-up channel"]
    });
  });

  it("requires the current accepted post-extraction result and refuses older accepted fallback", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week.");
    await seedAcceptedExtraction(dependencies, inquiry.id);
    await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: {
          ...acceptedExtractionOutput(),
          primaryCategoryKey: "repair_request"
        },
        candidateSource: "test_fixture",
        suppressStatusMutation: true
      },
      dependencies
    );
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);

    await expect(
      generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies)
    ).rejects.toThrow("guidance_input_required");
    await expect(
      dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)
    ).resolves.toHaveLength(historyBefore.length);
  });

  it("uses the inquiry snapshot after active/default guidance label drift", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(
      dependencies,
      "Niki needs AC repair next week. Can you guarantee same-day repair?",
      {
        businessConfigKey: "home-services-demo",
        businessConfigVersion: "1.0.0"
      }
    );
    await seedAcceptedExtraction(
      dependencies,
      inquiry.id,
      acceptedExtractionOutput({
        primaryCategoryKey: "repair_request",
        secondaryTagKeys: [],
        extractedFields: [
          field("customer_or_organization", "Niki", "Niki", "The customer was present."),
          field("contact_details", "niki@example.com", "niki@example.com", "Email was present."),
          field("site_or_location", "condo", "condo", "The site was present."),
          field("needs_or_issue_description", "AC repair", "AC repair", "The issue was present."),
          field("timeline_or_urgency", "next week", "next week", "The timing was present.")
        ],
        missingFieldKeys: ["equipment_or_area", "preferred_follow_up_channel"],
        suggestedRoute: {
          routeTargetKey: "dispatch_queue",
          reason: "Home repair requests route to dispatch.",
          confidence: 0.9
        },
        humanReviewRequired: true
      })
    );
    await createBusinessConfigVersion(
      {
        ...genericOperationsDemoConfig,
        businessConfigVersion: "1.1.0",
        isActive: true,
        isDefault: true,
        fieldDefinitions: genericOperationsDemoConfig.fieldDefinitions.map((definition) =>
          definition.key === "preferred_follow_up_channel"
            ? { ...definition, label: "Changed active label" }
            : definition
        )
      },
      dependencies.configRepository
    );

    const result = await generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies);

    expect(result.followUpGuidance).toMatchObject({
      businessConfigKey: "home-services-demo",
      businessConfigVersion: "1.0.0",
      missingFieldLabels: ["Equipment or area", "Preferred follow-up channel"],
      safetyDisposition: "accepted_customer_prompt",
      unsafeCommitmentCategoriesAvoided: expect.arrayContaining(["same-day repair"])
    });
    expect(result.followUpGuidance.suggestedNextStep?.text).toContain("Equipment or area");
    expect(result.followUpGuidance.suggestedNextStep?.text).not.toContain("Changed active label");
    expect(result.followUpGuidance.suggestedNextStep?.text).not.toMatch(/guarantee|same-day/i);
  });

  it("uses an internal note when extraction lacks request context", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme");
    await seedAcceptedExtraction(
      dependencies,
      inquiry.id,
      acceptedExtractionOutput({
        extractedFields: [
          field("customer_or_organization", "Acme", "Acme", "The customer was present.")
        ],
        missingFieldKeys: [
          "contact_details",
          "site_or_location",
          "needs_or_issue_description",
          "timeline_or_urgency",
          "preferred_follow_up_channel"
        ],
        humanReviewRequired: true
      })
    );

    const result = await generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies);

    expect(result.readiness.followUpReady).toBe(false);
    expect(result.followUpGuidance).toMatchObject({
      guidanceKind: "internal_note",
      safetyDisposition: "accepted_internal_note"
    });
    expect(result.followUpGuidance.suggestedNextStep?.text).toContain("Needs or issue description");
  });

  it("does not persist fabricated rejected guidance when the adapter throws", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedExtraction(dependencies, inquiry.id);
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);
    const eventsBefore = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    await expect(
      generateSafeFollowUpGuidanceForInquiry(
        inquiry.id,
        {
          adapter: {
            generateGuidance: async () => {
              throw new Error("adapter unavailable");
            }
          }
        },
        dependencies
      )
    ).rejects.toThrow("adapter unavailable");
    await expect(
      dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)
    ).resolves.toHaveLength(historyBefore.length);
    await expect(dependencies.eventRepository.list({ inquiryId: inquiry.id })).resolves.toHaveLength(
      eventsBefore.length
    );
  });

  it("fails hard when required approved guidance is missing from the inquiry snapshot", async () => {
    const dependencies = await createDependencies();
    await createBusinessConfigVersion(
      {
        ...genericOperationsDemoConfig,
        businessConfigKey: "missing-guidance-demo",
        businessConfigVersion: "1.0.0",
        displayName: "Missing Guidance Demo",
        approvedResponseGuidance: [{
          key: "custom_guidance_only",
          label: "Custom guidance only",
          guidance: "Ask only safe missing details.",
          prohibitedCommitments: ["quote"]
        }]
      },
      dependencies.configRepository
    );
    const inquiry = await createInquiry(
      dependencies,
      "Acme needs a service visit next week.",
      {
        businessConfigKey: "missing-guidance-demo",
        businessConfigVersion: "1.0.0"
      }
    );
    await seedAcceptedExtraction(dependencies, inquiry.id);
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);

    await expect(
      generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies)
    ).rejects.toThrow("approved response guidance must include one of");
    await expect(
      dependencies.aiQualificationRepository.listByInquiryId(inquiry.id)
    ).resolves.toHaveLength(historyBefore.length);
  });

  it("creates historical guidance revisions and blocks stale-current saves", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedExtraction(dependencies, inquiry.id);

    const first = await generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies);
    const second = await generateSafeFollowUpGuidanceForInquiry(inquiry.id, {}, dependencies);
    const history = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);

    expect(first.aiQualification.id).not.toBe(second.aiQualification.id);
    expect(history.at(-1)?.id).toBe(second.aiQualification.id);

    await expect(
      generateSafeFollowUpGuidanceForInquiry(
        inquiry.id,
        {
          adapter: {
            generateGuidance: async (input) => {
              await validateAndSaveAiQualificationOutput(
                {
                  inquiryId: inquiry.id,
                  candidateOutput: acceptedExtractionOutput({
                    confidenceRationale: "Concurrent extraction changed current result."
                  }),
                  candidateSource: "test_fixture",
                  suppressStatusMutation: true
                },
                dependencies
              );

              return safeInternalCandidate(input.referencedMissingFields);
            }
          }
        },
        dependencies
      )
    ).rejects.toThrow("current AI result changed");
  });

  it("rolls back guidance when event persistence fails", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Acme needs a service visit next week.");
    await seedAcceptedExtraction(dependencies, inquiry.id);
    const historyBefore = await dependencies.aiQualificationRepository.listByInquiryId(inquiry.id);

    await expect(
      generateSafeFollowUpGuidanceForInquiry(
        inquiry.id,
        {},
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

type FollowUpGuidanceTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InMemoryInquiryEventRepository;
  qualificationRepository: InMemoryQualificationRepository;
  aiQualificationRepository: InMemoryAiQualificationRepository;
};

async function createDependencies(): Promise<FollowUpGuidanceTestDependencies> {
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
  dependencies: FollowUpGuidanceTestDependencies,
  originalMessage: string,
  overrides: {
    businessConfigKey?: string;
    businessConfigVersion?: string;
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

async function seedAcceptedExtraction(
  dependencies: FollowUpGuidanceTestDependencies,
  inquiryId: string,
  output: AiQualificationOutput = acceptedExtractionOutput()
) {
  return validateAndSaveAiQualificationOutput(
    {
      inquiryId,
      candidateOutput: output,
      candidateSource: "test_fixture",
      suppressStatusMutation: true
    },
    dependencies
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

function safeInternalCandidate(
  referencedMissingFields: SafeFollowUpGuidanceCandidate["referencedMissingFields"] = []
): SafeFollowUpGuidanceCandidate {
  const labels = referencedMissingFields.map((field) => field.label).join(", ");

  return {
    suggestedNextStep: labels
      ? `Staff should review missing ${labels} before customer follow-up.`
      : "Review the complete record before any customer commitment.",
    guidanceKind: "internal_note",
    guidanceRationale: "Complete inquiry still requires staff approval before action.",
    guidanceConfidence: 0.82,
    appliedGuidanceKeys: ["internal_next_step"],
    referencedMissingFields,
    safetyDisposition: "accepted_internal_note",
    unsafeCommitmentCategoriesAvoided: [],
    riskFlags: [],
    reviewReasonKeys: ["commitment_review"]
  };
}

function acceptedExtractionOutput(overrides: Partial<AiQualificationOutput> = {}): AiQualificationOutput {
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
    },
    ...overrides
  };
}

function baseExtractionResult(overrides: Partial<AiQualificationResultRecord> = {}): AiQualificationResultRecord {
  return {
    id: "ai-qualification-base",
    inquiryId: "inquiry-1",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    validationStatus: "accepted",
    aiHumanReviewRequired: true,
    enforcedHumanReviewRequired: true,
    failureReason: null,
    validationIssues: [],
    reviewReasonKeys: ["missing_required_fields"],
    candidateSource: "test_fixture",
    actorType: "system",
    actorId: "field-extraction-test",
    actorLabel: "Field extraction test",
    createdAt: new Date("2026-06-19T00:00:00.000Z"),
    updatedAt: new Date("2026-06-19T00:00:00.000Z"),
    ...acceptedExtractionOutput(),
    ...overrides
  };
}

function baseInquiry() {
  return {
    id: "inquiry-1",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    source: "manual_entry" as const,
    channel: "demo" as const,
    channelMessageId: null,
    senderIdentifier: null,
    senderName: "Mara",
    originalMessage: "Hi, I need help with a job next week. Can someone give me a quote?",
    normalizedMessage: "Hi, I need help with a job next week. Can someone give me a quote?",
    receivedAt: new Date("2026-06-19T00:00:00.000Z"),
    status: "New" as const,
    processingStatus: "Pending" as const,
    duplicateCheckStatus: "Unique" as const,
    duplicateMatchType: null,
    duplicateMatchedInquiryId: null,
    duplicateReason: null,
    duplicateCheckedAt: null,
    duplicateWindowMs: null,
    createdAt: new Date("2026-06-19T00:00:00.000Z"),
    updatedAt: new Date("2026-06-19T00:00:00.000Z"),
    attachmentReferences: []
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

function missingField(fieldKey: string, label: string) {
  return {
    fieldKey,
    label,
    requiredBySnapshotId: "generic-operations-demo-1.0.0"
  };
}

function completeServiceJobQualificationFields() {
  return [
    { fieldKey: "customer_or_organization", value: "Acme" },
    { fieldKey: "contact_details", value: "mara@example.com" },
    { fieldKey: "site_or_location", value: "Warehouse 2" },
    { fieldKey: "needs_or_issue_description", value: "service visit" },
    { fieldKey: "timeline_or_urgency", value: "next week" },
    { fieldKey: "preferred_follow_up_channel", value: "Email" }
  ];
}
