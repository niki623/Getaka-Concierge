import { describe, expect, it } from "vitest";
import { genericOperationsDemoConfig } from "../configuration/seed-data";
import { validateAiQualificationOutputAgainstConfig } from "./service";
import { AI_QUALIFICATION_CONTRACT_VERSION } from "./schema";
import { mapClassificationCandidateToAiQualificationOutput } from "./classification";

describe("classification-to-contract mapping", () => {
  it("maps a config-bound classification candidate into conservative AI output", () => {
    const output = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: ["project_inquiry"],
        confidence: 0.91,
        rationale: "The message clearly asks for a service visit.",
        reviewRequired: false
      },
      genericOperationsDemoConfig
    );

    expect(output).toMatchObject({
      contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      extractedFields: [],
      confidence: 0.91,
      confidenceRationale: "The message clearly asks for a service visit.",
      suggestedRoute: {
        routeTargetKey: "service_operations"
      },
      humanReviewRequired: false,
      suggestedNextStep: {
        kind: "internal_note",
        requiresStaffApproval: true
      }
    });
    expect(output.missingFieldKeys).toEqual([
      "customer_or_organization",
      "contact_details",
      "site_or_location",
      "needs_or_issue_description",
      "timeline_or_urgency",
      "preferred_follow_up_channel"
    ]);

    expect(validateAiQualificationOutputAgainstConfig(output, genericOperationsDemoConfig)).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true
    });
  });

  it("uses the snapshotted confidence policy for review and escalation boundaries", () => {
    const atStaffThreshold = mapClassificationCandidateToAiQualificationOutput(
      candidateWithConfidence(0.7),
      genericOperationsDemoConfig
    );
    const justBelowStaffThreshold = mapClassificationCandidateToAiQualificationOutput(
      candidateWithConfidence(0.69),
      genericOperationsDemoConfig
    );
    const belowEscalationThreshold = mapClassificationCandidateToAiQualificationOutput(
      candidateWithConfidence(0.49),
      genericOperationsDemoConfig
    );

    expect(atStaffThreshold).toMatchObject({
      primaryCategoryKey: "service_job_request",
      humanReviewRequired: false
    });
    expect(justBelowStaffThreshold).toMatchObject({
      primaryCategoryKey: "service_job_request",
      humanReviewRequired: true
    });
    expect(belowEscalationThreshold).toMatchObject({
      primaryCategoryKey: "human_escalation",
      humanReviewRequired: true,
      suggestedRoute: {
        routeTargetKey: "staff_review"
      }
    });
    expect(belowEscalationThreshold.riskFlags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          riskKey: "low_confidence_review",
          holdReasonKey: "low_confidence"
        })
      ])
    );
  });

  it("lets the existing contract validator reject duplicate or primary-repeating secondary tags", () => {
    const duplicateSecondaryOutput = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: ["project_inquiry", "project_inquiry"],
        confidence: 0.91,
        rationale: "The message spans service and project work.",
        reviewRequired: false
      },
      genericOperationsDemoConfig
    );
    const primaryRepeatingOutput = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: ["service_job_request"],
        confidence: 0.91,
        rationale: "The message repeats the primary as a secondary tag.",
        reviewRequired: false
      },
      genericOperationsDemoConfig
    );

    expect(
      validateAiQualificationOutputAgainstConfig(
        duplicateSecondaryOutput,
        genericOperationsDemoConfig
      )
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed"
    });
    expect(
      validateAiQualificationOutputAgainstConfig(
        primaryRepeatingOutput,
        genericOperationsDemoConfig
      )
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed"
    });
  });

  it("lets the contract max reject secondary tags beyond the allowed count", () => {
    const output = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: Array.from({ length: 11 }, (_, index) => `secondary_tag_${index}`),
        confidence: 0.91,
        rationale: "The adapter returned more secondary tags than the contract allows.",
        reviewRequired: false
      },
      genericOperationsDemoConfig
    );

    expect(output.secondaryTagKeys).toHaveLength(11);
    expect(
      validateAiQualificationOutputAgainstConfig(output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed"
    });
  });

  it("lets wrong route targets and review keys reject through the existing validation path", () => {
    const output = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: [],
        confidence: 0.91,
        rationale: "The message asks for a service visit.",
        reviewRequired: true,
        suggestedRoute: {
          routeTargetKey: "dispatch_queue",
          rationale: "Adapter selected a route from another configuration."
        },
        reviewReasonKeys: ["outside_review_reason"]
      },
      genericOperationsDemoConfig
    );
    const validation = validateAiQualificationOutputAgainstConfig(
      output,
      genericOperationsDemoConfig
    );

    expect(validation).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(validation.issues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining([
        "suggestedRoute.routeTargetKey",
        "riskFlags.0.riskKey"
      ])
    );
  });

  it("does not mask invalid adapter routes when low confidence escalates the category", () => {
    const output = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: [],
        confidence: 0.49,
        rationale: "Low-confidence service classification with wrong route.",
        reviewRequired: true,
        suggestedRoute: {
          routeTargetKey: "dispatch_queue",
          rationale: "Adapter selected a route from another configuration."
        }
      },
      genericOperationsDemoConfig
    );
    const validation = validateAiQualificationOutputAgainstConfig(
      output,
      genericOperationsDemoConfig
    );

    expect(output).toMatchObject({
      primaryCategoryKey: "human_escalation",
      suggestedRoute: {
        routeTargetKey: "dispatch_queue"
      }
    });
    expect(validation).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(validation.issues.map((issue) => issue.path)).toContain(
      "suggestedRoute.routeTargetKey"
    );
  });

  it("rejects low-confidence classifications when the config lacks human escalation", () => {
    const configWithoutHumanEscalation = {
      ...genericOperationsDemoConfig,
      categories: genericOperationsDemoConfig.categories.filter(
        (category) => category.key !== "human_escalation"
      ),
      requiredFieldRules: genericOperationsDemoConfig.requiredFieldRules.filter(
        (rule) => rule.categoryKey !== "human_escalation"
      ),
      routingRules: genericOperationsDemoConfig.routingRules.filter(
        (rule) => rule.categoryKey !== "human_escalation"
      )
    };
    const output = mapClassificationCandidateToAiQualificationOutput(
      candidateWithConfidence(0.49),
      configWithoutHumanEscalation
    );
    const validation = validateAiQualificationOutputAgainstConfig(
      output,
      configWithoutHumanEscalation
    );

    expect(output.primaryCategoryKey).toBe("human_escalation");
    expect(validation).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(validation.issues.map((issue) => issue.path)).toContain("primaryCategoryKey");
  });

  it("uses configured route rules when the adapter suggests a null route", () => {
    const output = mapClassificationCandidateToAiQualificationOutput(
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: [],
        confidence: 0.91,
        rationale: "The adapter selected a category but no route.",
        reviewRequired: false,
        suggestedRoute: {
          routeTargetKey: null,
          rationale: "Adapter could not choose a route."
        }
      },
      genericOperationsDemoConfig
    );

    expect(output.suggestedRoute.routeTargetKey).toBe("service_operations");
    expect(
      validateAiQualificationOutputAgainstConfig(output, genericOperationsDemoConfig)
    ).toMatchObject({
      validationStatus: "accepted"
    });
  });

  it("does not invent low-confidence risk keys absent from the config snapshot", () => {
    const configWithoutLowConfidenceRisk = {
      ...genericOperationsDemoConfig,
      holdReasons: genericOperationsDemoConfig.holdReasons.filter(
        (reason) => reason.key !== "low_confidence"
      ),
      escalationRules: genericOperationsDemoConfig.escalationRules.filter(
        (rule) => rule.key !== "low_confidence_review"
      )
    };
    const output = mapClassificationCandidateToAiQualificationOutput(
      candidateWithConfidence(0.69),
      configWithoutLowConfidenceRisk
    );

    expect(output.humanReviewRequired).toBe(true);
    expect(output.riskFlags).toEqual([]);
    expect(
      validateAiQualificationOutputAgainstConfig(output, configWithoutLowConfidenceRisk)
    ).toMatchObject({
      validationStatus: "accepted",
      enforcedHumanReviewRequired: true
    });
  });
});

function candidateWithConfidence(confidence: number) {
  return {
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: [],
    confidence,
    rationale: `Classifier confidence ${confidence}.`,
    reviewRequired: false
  };
}
