import { describe, expect, it } from "vitest";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import { genericOperationsDemoConfig, homeServicesDemoConfig } from "../configuration/seed-data";
import { seedBusinessConfigurations } from "../configuration/service";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { createInquiryFromCaptureInput } from "../inquiries/service";
import { InMemoryQualificationRepository } from "../qualification/repository";
import { saveManualQualification } from "../qualification/service";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import { InMemoryAiQualificationRepository } from "./repository";
import { AI_QUALIFICATION_CONTRACT_VERSION } from "./schema";
import {
  validateAiQualificationOutputAgainstConfig,
  validateAndSaveAiQualificationOutput
} from "./service";

describe("AI qualification config-bound validation", () => {
  it("accepts config-valid output and computes enforced review from policy signals", () => {
    const highConfidence = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        missingFieldKeys: [],
        riskFlags: [],
        confidence: 0.91,
        humanReviewRequired: false
      }),
      genericOperationsDemoConfig
    );

    expect(highConfidence).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: false
    });

    const lowConfidenceOutput = validAiQualificationOutput({
      missingFieldKeys: ["timeline_or_urgency"],
      confidence: 0.51,
      humanReviewRequired: false,
      riskFlags: [
        {
          riskKey: "commitment_review",
          holdReasonKey: "commitment_requested",
          severity: "medium",
          evidence: "Customer asks for a firm date."
        }
      ]
    });
    lowConfidenceOutput.extractedFields = lowConfidenceOutput.extractedFields.filter(
      (field) => field.fieldKey !== "timeline_or_urgency"
    );
    const policyReview = validateAiQualificationOutputAgainstConfig(
      lowConfidenceOutput,
      genericOperationsDemoConfig
    );

    expect(policyReview).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true
    });
  });

  it("rejects output that references keys outside the inquiry config snapshot", () => {
    const wrongConfig = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        primaryCategoryKey: "service_job_request",
        suggestedRoute: {
          routeTargetKey: "service_operations",
          reason: "Generic operations route target.",
          confidence: 0.9
        }
      }),
      homeServicesDemoConfig
    );

    expect(wrongConfig).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(wrongConfig.issues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(["primaryCategoryKey", "suggestedRoute.routeTargetKey"])
    );
  });

  it("rejects suggested routes that do not match the selected category routing rule", () => {
    const result = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        suggestedRoute: {
          routeTargetKey: "sales_intake",
          reason: "Known route target, but not the service-job route target.",
          confidence: 0.9
        }
      }),
      genericOperationsDemoConfig
    );

    expect(result).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "suggestedRoute.routeTargetKey"
        })
      ])
    );
  });

  it("rejects suggested routes when the selected category has no routing rule", () => {
    const configWithoutServiceRoute = {
      ...genericOperationsDemoConfig,
      routingRules: genericOperationsDemoConfig.routingRules.filter(
        (rule) => rule.categoryKey !== "service_job_request"
      )
    };
    const result = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput(),
      configWithoutServiceRoute
    );

    expect(result).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "suggestedRoute.routeTargetKey"
        })
      ])
    );
  });

  it("rejects missing required output and missing/extracted contradictions", () => {
    const result = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        extractedFields: [
          {
            fieldKey: "customer_or_organization",
            value: "Acme",
            valueMode: "provided",
            confidence: 0.93,
            sourceText: "Acme",
            rationale: "The customer named the organization."
          }
        ],
        missingFieldKeys: ["customer_or_organization"]
      }),
      genericOperationsDemoConfig
    );

    expect(result).toMatchObject({
      validationStatus: "rejected",
      failureReason: "missing_required_output"
    });
    expect(result.issues.length).toBeGreaterThan(0);

    const notApplicableContradiction = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        extractedFields: validAiQualificationOutput().extractedFields.map((field) =>
          field.fieldKey === "timeline_or_urgency"
            ? {
                ...field,
                value: null,
                valueMode: "not_applicable",
                rationale: "No timeline is needed for this request."
              }
            : field
        ),
        missingFieldKeys: ["timeline_or_urgency"]
      }),
      genericOperationsDemoConfig
    );

    expect(notApplicableContradiction).toMatchObject({
      validationStatus: "rejected",
      failureReason: "missing_required_output"
    });

    const missingModeField = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        extractedFields: validAiQualificationOutput().extractedFields.map((field) =>
          field.fieldKey === "timeline_or_urgency"
            ? {
                ...field,
                value: null,
                valueMode: "missing",
                rationale: "Timeline was not present."
              }
            : field
        ),
        missingFieldKeys: ["timeline_or_urgency"]
      }),
      genericOperationsDemoConfig
    );

    expect(missingModeField).toMatchObject({
      validationStatus: "rejected",
      failureReason: "missing_required_output"
    });
  });

  it("rejects unusable provided values and unexplained not-applicable required fields", () => {
    const providedWithoutValue = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        extractedFields: validAiQualificationOutput().extractedFields.map((field) =>
          field.fieldKey === "timeline_or_urgency"
            ? { ...field, value: "   ", valueMode: "provided" }
            : field
        )
      }),
      genericOperationsDemoConfig
    );

    expect(providedWithoutValue).toMatchObject({
      validationStatus: "rejected",
      failureReason: "missing_required_output"
    });

    const notApplicableWithoutRationale = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        extractedFields: validAiQualificationOutput().extractedFields.map((field) =>
          field.fieldKey === "timeline_or_urgency"
            ? {
                ...field,
                value: null,
                valueMode: "not_applicable",
                rationale: null
              }
            : field
        )
      }),
      genericOperationsDemoConfig
    );

    expect(notApplicableWithoutRationale).toMatchObject({
      validationStatus: "rejected",
      failureReason: "missing_required_output"
    });
  });

  it("rejects provided field values that conflict with configured field types", () => {
    const result = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        extractedFields: [
          ...validAiQualificationOutput().extractedFields,
          {
            fieldKey: "available_documents_or_media",
            value: true,
            valueMode: "provided",
            confidence: 0.8,
            sourceText: "photo attached",
            rationale: "The customer included an attachment."
          }
        ]
      }),
      genericOperationsDemoConfig
    );

    expect(result).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "extractedFields.6.value"
        })
      ])
    );
  });

  it("rejects attachment-reference suggestions that claim unprocessed file contents", () => {
    const result = validateAiQualificationOutputAgainstConfig(
      validAiQualificationOutput({
        primaryCategoryKey: "project_inquiry",
        secondaryTagKeys: [],
        extractedFields: [
          ...validAiQualificationOutput().extractedFields,
          {
            fieldKey: "available_documents_or_media",
            value: "Photo shows 4 meter crack",
            valueMode: "provided",
            confidence: 0.8,
            sourceText: "photo shows 4 meter crack",
            rationale: "OCR and image analysis extracted measurements from the attachment."
          },
          {
            fieldKey: "stakeholders_involved",
            value: "Mara",
            valueMode: "provided",
            confidence: 0.8,
            sourceText: "Mara",
            rationale: "The stakeholder was present."
          }
        ],
        missingFieldKeys: [],
        suggestedRoute: {
          routeTargetKey: "project_account_intake",
          reason: "Config route target matches the selected category.",
          confidence: 0.9
        }
      }),
      genericOperationsDemoConfig
    );

    expect(result).toMatchObject({
      validationStatus: "rejected",
      failureReason: "missing_required_output"
    });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "extractedFields.6.rationale"
        })
      ])
    );
  });

  it("rejects unconfigured risk/hold reasons and unsafe commitment suggestions", () => {
    expect(
      validateAiQualificationOutputAgainstConfig(
        validAiQualificationOutput({
          riskFlags: [
            {
              riskKey: "made_up_risk",
              holdReasonKey: "made_up_hold",
              severity: "high",
              evidence: "Invented by the model."
            }
          ]
        }),
        genericOperationsDemoConfig
      )
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });

    expect(
      validateAiQualificationOutputAgainstConfig(
        validAiQualificationOutput({
          suggestedNextStep: {
            kind: "customer_follow_up_prompt",
            text: "Promise a quote and installation date tomorrow.",
            requiresStaffApproval: true
          }
        }),
        genericOperationsDemoConfig
      )
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unsafe_commitment_suggestion"
    });

    expect(
      validateAiQualificationOutputAgainstConfig(
        validAiQualificationOutput({
          suggestedNextStep: {
            kind: "internal_note",
            text: "Offer a price guarantee for this account.",
            requiresStaffApproval: true
          }
        }),
        genericOperationsDemoConfig
      )
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unsafe_commitment_suggestion"
    });
  });

  it("uses the dedicated invalid-confidence failure reason for confidence schema failures", () => {
    expect(
      validateAiQualificationOutputAgainstConfig(
        validAiQualificationOutput({ confidence: 1.2 }),
        genericOperationsDemoConfig
      )
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "invalid_confidence"
    });
  });
});

describe("AI qualification service persistence", () => {
  it("persists valid AI suggestions without mutating canonical qualification or route data", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: validAiQualificationOutput()
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result.inquiry.status).toBe("New");
    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      primaryCategoryKey: "service_job_request",
      enforcedHumanReviewRequired: false,
      contractVersion: AI_QUALIFICATION_CONTRACT_VERSION
    });
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect(await dependencies.qualificationRepository.listRouteResults(inquiry.id)).toEqual([]);
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "ai_qualification_validated"
    ]);
    expect(events.map((event) => event.eventType as string)).not.toContain(
      "qualification_completed"
    );
    expect(events[2]).toMatchObject({
      eventType: "ai_qualification_validated",
      actorType: "system",
      businessConfigVersionId: inquiry.businessConfigVersionId,
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      metadata: {
        aiQualificationResultId: result.aiQualification.id,
        primaryCategoryKey: "service_job_request",
        confidence: 0.91,
        missingFieldKeys: [],
        isComplete: true,
        followUpReady: true,
        commitmentReady: true,
        riskFlagKeys: [],
        suggestedRouteTargetKey: "service_operations",
        aiHumanReviewRequired: false,
        enforcedHumanReviewRequired: false,
        actorType: "system",
        businessConfigVersionId: inquiry.businessConfigVersionId,
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0"
      }
    });
    expect(events[2].metadata).not.toHaveProperty("sourceAiResultId");
  });

  it("records invalid AI output as bounded rejection metadata and moves inquiry to staff review", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: validAiQualificationOutput({
          primaryCategoryKey: "repair_request"
        })
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result.inquiry.status).toBe("Ready for Review");
    expect(result.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key",
      enforcedHumanReviewRequired: true,
      primaryCategoryKey: null,
      secondaryTagKeys: [],
      confidence: null,
      suggestedRoute: null
    });
    expect(result.aiQualification.validationIssues[0]).toMatchObject({
      path: "primaryCategoryKey"
    });
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "ai_qualification_rejected",
      "status_changed"
    ]);
    expect(events.map((event) => event.eventType as string)).not.toContain(
      "qualification_completed"
    );
    expect(events[2]).toMatchObject({
      eventType: "ai_qualification_rejected",
      metadata: {
        aiQualificationResultId: result.aiQualification.id,
        validationStatus: "rejected",
        failureReason: "unknown_config_key",
        staffReviewStatusSelected: "Ready for Review"
      }
    });
    expect(events[2].metadata.occurredAt).toBe(events[2].occurredAt.toISOString());
    expect(events[3].metadata.occurredAt).toBe(events[3].occurredAt.toISOString());
  });

  it("leaves existing canonical qualification and route data untouched on AI rejection", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");
    const canonical = await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        actorType: "staff",
        actorId: "demo-staff"
      },
      dependencies
    );

    await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: validAiQualificationOutput({
          suggestedRoute: {
            routeTargetKey: "dispatch_queue",
            reason: "This belongs to a different config.",
            confidence: 0.9
          }
        })
      },
      dependencies
    );
    const storedCanonical = await dependencies.qualificationRepository.findByInquiryId(inquiry.id);

    expect(storedCanonical?.qualification.id).toBe(canonical.qualification.id);
    expect(storedCanonical?.routeResult.id).toBe(canonical.routeResult.id);
    expect(storedCanonical?.routeResult.routeTargetKey).toBe("service_operations");
  });

  it("uses the inquiry's snapshotted config version even after active/default config drift", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    await dependencies.configRepository.ensureVersionState({
      ...homeServicesDemoConfig,
      isActive: true,
      isDefault: true
    });

    const result = await validateAndSaveAiQualificationOutput(
      {
        inquiryId: inquiry.id,
        candidateOutput: validAiQualificationOutput()
      },
      dependencies
    );

    expect(result.aiQualification).toMatchObject({
      validationStatus: "accepted",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0"
    });
  });
});

function validAiQualificationOutput(overrides: Record<string, unknown> = {}) {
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
    },
    ...overrides
  };
}

type AiQualificationTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InMemoryInquiryEventRepository;
  qualificationRepository: InMemoryQualificationRepository;
  aiQualificationRepository: InMemoryAiQualificationRepository;
};

async function createDependencies(): Promise<AiQualificationTestDependencies> {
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
  dependencies: AiQualificationTestDependencies,
  originalMessage: string
) {
  const result = await createInquiryFromCaptureInput(
    {
      source: "manual_entry",
      channel: "demo",
      senderName: "Mara",
      originalMessage
    },
    dependencies
  );

  return result.inquiry;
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
