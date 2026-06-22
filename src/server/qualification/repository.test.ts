import { describe, expect, it } from "vitest";
import { InMemoryQualificationRepository } from "./repository";
import type { PersistQualificationInput } from "./types";

describe("qualification repository", () => {
  it("persists current canonical qualification, fields, and current route pointer", async () => {
    const repository = new InMemoryQualificationRepository();

    const first = await repository.saveSnapshot(buildPersistInput());
    const stored = await repository.findByInquiryId("inquiry-1");

    expect(stored?.qualification).toMatchObject({
      inquiryId: "inquiry-1",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      missingFieldKeys: [],
      suggestedNextAction: "Assign for service triage.",
      currentRouteResultId: first.routeResult.id
    });
    expect(stored?.qualification.fields).toEqual([
      expect.objectContaining({
        fieldKey: "customer_or_organization",
        value: "Acme",
        valueMode: "provided",
        isRequired: true,
        isMissing: false
      })
    ]);
    expect(stored?.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "service_operations",
      assignmentMode: "rule_based"
    });
  });

  it("replaces current qualification while preserving route-result history", async () => {
    const repository = new InMemoryQualificationRepository();

    const first = await repository.saveSnapshot(buildPersistInput());
    const second = await repository.saveSnapshot(
      buildPersistInput({
        routeResult: {
          ...buildPersistInput().routeResult,
          decision: "held",
          routeTargetKey: null,
          assignmentMode: "manual",
          holdReasonKey: "technical_or_commercial_review",
          reason: "staff_hold:technical_or_commercial_review"
        }
      })
    );
    const stored = await repository.findByInquiryId("inquiry-1");
    const history = await repository.listRouteResults("inquiry-1");

    expect(stored?.qualification.currentRouteResultId).toBe(second.routeResult.id);
    expect(stored?.routeResult.id).toBe(second.routeResult.id);
    expect(history.map((routeResult) => routeResult.id)).toEqual([
      first.routeResult.id,
      second.routeResult.id
    ]);
  });

  it("defensively clones stored values", async () => {
    const repository = new InMemoryQualificationRepository();
    const saved = await repository.saveSnapshot(buildPersistInput());

    saved.qualification.missingFieldKeys.push("mutated");
    saved.qualification.fields[0].value = "mutated";

    const stored = await repository.findByInquiryId("inquiry-1");

    expect(stored?.qualification.missingFieldKeys).toEqual([]);
    expect(stored?.qualification.fields[0].value).toBe("Acme");
  });
});

function buildPersistInput(
  overrides: Partial<PersistQualificationInput> = {}
): PersistQualificationInput {
  const base: PersistQualificationInput = {
    inquiryId: "inquiry-1",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    qualification: {
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      fields: [
        {
          fieldKey: "customer_or_organization",
          value: "Acme",
          valueMode: "provided",
          isRequired: true,
          isMissing: false,
          note: null
        }
      ],
      missingFieldKeys: [],
      holdReasonKey: null,
      suggestedNextAction: "Assign for service triage.",
      actorType: "staff",
      actorId: "demo-staff",
      actorLabel: null
    },
    routeResult: {
      decision: "routed",
      routeTargetKey: "service_operations",
      ownerId: null,
      workflowKey: null,
      assignmentMode: "rule_based",
      holdReasonKey: null,
      reason: "routing_rule:service_job_request",
      actorType: "staff",
      actorId: "demo-staff",
      actorLabel: null
    }
  };

  return { ...base, ...overrides };
}
