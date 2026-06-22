import { describe, expect, it } from "vitest";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  aiQualificationAuthorityByField,
  aiQualificationOutputSchema,
  aiQualificationResultRecordSchema
} from "./schema";

describe("AI qualification output schema", () => {
  it("accepts the strict v1 structured-output contract", () => {
    const parsed = aiQualificationOutputSchema.parse(validAiQualificationOutput());

    expect(parsed.contractVersion).toBe(AI_QUALIFICATION_CONTRACT_VERSION);
    expect(parsed).toMatchObject({
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      confidence: 0.91,
      humanReviewRequired: false
    });
    expect(aiQualificationAuthorityByField).toMatchObject({
      primaryCategoryKey: "system-validated",
      suggestedRoute: "ai-suggested",
      suggestedNextStep: "ai-suggested",
      humanReviewRequired: "ai-suggested",
      enforcedHumanReviewRequired: "system-enforced"
    });
  });

  it("requires every top-level field and rejects unrecognized keys", () => {
    const missingRequired = { ...validAiQualificationOutput() } as Record<string, unknown>;
    delete missingRequired.primaryCategoryKey;

    expect(aiQualificationOutputSchema.safeParse(missingRequired).success).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        unexpectedTopLevel: true
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        suggestedRoute: {
          routeTargetKey: "service_operations",
          reason: "Config route target matches the selected category.",
          confidence: 0.9,
          unexpectedNested: true
        }
      }).success
    ).toBe(false);
  });

  it("rejects duplicate keys, invalid confidence, blank rationale, and overlong suggestions", () => {
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        secondaryTagKeys: ["project_inquiry", "project_inquiry"]
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        extractedFields: [
          ...validAiQualificationOutput().extractedFields,
          validAiQualificationOutput().extractedFields[0]
        ]
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        missingFieldKeys: ["site_or_location", "site_or_location"]
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        riskFlags: [
          {
            riskKey: "commitment_review",
            holdReasonKey: "commitment_requested",
            severity: "medium",
            evidence: "Customer asks for a commitment."
          },
          {
            riskKey: "commitment_review",
            holdReasonKey: "commitment_requested",
            severity: "high",
            evidence: "Customer repeats the commitment request."
          }
        ]
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        primaryCategoryKey: `a${"x".repeat(160)}`
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        secondaryTagKeys: ["service_job_request"]
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        confidence: 1.01
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        confidenceRationale: " "
      }).success
    ).toBe(false);
    expect(
      aiQualificationOutputSchema.safeParse({
        ...validAiQualificationOutput(),
        suggestedNextStep: {
          kind: "customer_follow_up_prompt",
          text: "x".repeat(501),
          requiresStaffApproval: true
        }
      }).success
    ).toBe(false);
  });

  it("rejects persisted result records with accepted/rejected state contradictions", () => {
    expect(
      aiQualificationResultRecordSchema.safeParse({
        ...validAiQualificationResultRecord(),
        validationStatus: "accepted",
        failureReason: "schema_validation_failed"
      }).success
    ).toBe(false);

    expect(
      aiQualificationResultRecordSchema.safeParse({
        ...validAiQualificationResultRecord(),
        validationStatus: "rejected",
        primaryCategoryKey: "service_job_request",
        failureReason: "schema_validation_failed",
        validationIssues: [{ path: "$", message: "Invalid output." }],
        enforcedHumanReviewRequired: true
      }).success
    ).toBe(false);
  });
});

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
      }
    ],
    missingFieldKeys: ["site_or_location"],
    confidence: 0.91,
    confidenceRationale: "The message clearly asks for a service visit.",
    riskFlags: [
      {
        riskKey: "commitment_review",
        holdReasonKey: "commitment_requested",
        severity: "medium",
        evidence: "Customer asks whether the team can commit to a date."
      }
    ],
    suggestedRoute: {
      routeTargetKey: "service_operations",
      reason: "Config route target matches the selected category.",
      confidence: 0.9
    },
    humanReviewRequired: false,
    suggestedNextStep: {
      kind: "customer_follow_up_prompt",
      text: "Ask for the site or location before confirming next steps.",
      requiresStaffApproval: true
    }
  };
}

function validAiQualificationResultRecord() {
  return {
    id: "ai-qualification-1",
    inquiryId: "inquiry-1",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    validationStatus: "accepted",
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: ["project_inquiry"],
    extractedFields: validAiQualificationOutput().extractedFields,
    missingFieldKeys: [],
    confidence: 0.91,
    confidenceRationale: "The message clearly asks for a service visit.",
    riskFlags: [],
    suggestedRoute: {
      routeTargetKey: "service_operations",
      reason: "Config route target matches the selected category.",
      confidence: 0.9
    },
    aiHumanReviewRequired: false,
    enforcedHumanReviewRequired: false,
    suggestedNextStep: {
      kind: "customer_follow_up_prompt",
      text: "Ask for the site or location before confirming next steps.",
      requiresStaffApproval: true
    },
    failureReason: null,
    validationIssues: [],
    reviewReasonKeys: [],
    candidateSource: "test_fixture",
    actorType: "system",
    actorId: "ai-contract-test",
    actorLabel: "AI contract test",
    createdAt: new Date("2026-06-19T00:00:00.000Z"),
    updatedAt: new Date("2026-06-19T00:00:00.000Z")
  };
}
