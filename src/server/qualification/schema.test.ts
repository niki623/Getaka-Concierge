import { describe, expect, it } from "vitest";
import { genericOperationsDemoConfig, homeServicesDemoConfig } from "../configuration/seed-data";
import {
  computeQualificationDraft,
  qualificationAssignmentModeSchema,
  qualificationFieldValueModeSchema,
  qualificationInputSchema,
  routeDecisionSchema
} from "./schema";

describe("manual qualification schema", () => {
  it("defines bounded manual route contracts without AI suggestion fields", () => {
    expect(qualificationAssignmentModeSchema.options).toEqual([
      "manual",
      "rule_based",
      "staff_confirmed"
    ]);
    expect(routeDecisionSchema.options).toEqual(["routed", "held"]);
    expect(qualificationFieldValueModeSchema.options).toEqual([
      "provided",
      "missing",
      "not_applicable"
    ]);

    expect(() =>
      qualificationInputSchema.parse({
        inquiryId: "inquiry-1",
        primaryCategoryKey: "service_job_request",
        fields: [],
        actorType: "staff",
        aiConfidence: 0.92,
        generatedCustomerReply: "We can do this tomorrow."
      })
    ).toThrow();
  });

  it("validates keys against the inquiry configuration snapshot", () => {
    const input = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" }
      ],
      actorType: "staff",
      actorId: "demo-staff",
      suggestedNextAction: "Assign to service operations for triage."
    });

    const draft = computeQualificationDraft(input, genericOperationsDemoConfig);

    expect(draft.qualification.primaryCategoryKey).toBe("service_job_request");
    expect(draft.qualification.missingFieldKeys).toEqual([]);
    expect(draft.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "service_operations",
      assignmentMode: "rule_based",
      holdReasonKey: null,
      defaultStatus: "Assigned"
    });
    expect(draft.qualification.suggestedNextAction).toBe(
      "Assign to service operations for triage."
    );

    expect(() =>
      computeQualificationDraft(
        { ...input, primaryCategoryKey: "repair_request" },
        genericOperationsDemoConfig
      )
    ).toThrow();
    expect(() =>
      computeQualificationDraft(
        { ...input, primaryCategoryKey: "service_job_request" },
        homeServicesDemoConfig
      )
    ).toThrow();
  });

  it("computes missing required fields from configured rules", () => {
    const input = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "project_inquiry",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" }
      ],
      actorType: "staff",
      actorId: "demo-staff",
      note: "Customer did not provide the full project context."
    });

    const draft = computeQualificationDraft(input, genericOperationsDemoConfig);

    expect(draft.qualification.missingFieldKeys).toEqual([
      "available_documents_or_media",
      "current_stage",
      "needs_or_issue_description",
      "preferred_follow_up_channel",
      "stakeholders_involved",
      "timeline_or_urgency"
    ]);
    expect(draft.routeResult).toMatchObject({
      decision: "held",
      holdReasonKey: "missing_required_fields",
      routeTargetKey: null,
      defaultStatus: "Needs Info"
    });
  });

  it("requires staff-confirmed or manual mode for route overrides", () => {
    const baseInput = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "service_job_request",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" }
      ],
      routeTargetKey: "staff_review",
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(() => computeQualificationDraft(baseInput, genericOperationsDemoConfig)).toThrow();

    expect(
      computeQualificationDraft(
        { ...baseInput, assignmentMode: "staff_confirmed" },
        genericOperationsDemoConfig
      ).routeResult
    ).toMatchObject({
      assignmentMode: "staff_confirmed",
      decision: "routed",
      routeTargetKey: "staff_review"
    });
  });

  it("rejects rule-based route and hold values that do not exactly match the deterministic result", () => {
    const completeInput = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "service_job_request",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" }
      ],
      holdReasonKey: "missing_required_fields",
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(() => computeQualificationDraft(completeInput, genericOperationsDemoConfig)).toThrow(
      /Rule-based hold reason/
    );

    const incompleteInput = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "project_inquiry",
      fields: [],
      routeTargetKey: "service_operations",
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(() => computeQualificationDraft(incompleteInput, genericOperationsDemoConfig)).toThrow(
      /Rule-based route target/
    );
  });

  it("keeps staff-confirmed deterministic holds held when staff does not override them", () => {
    const input = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "human_escalation",
      fields: [],
      assignmentMode: "staff_confirmed",
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(computeQualificationDraft(input, genericOperationsDemoConfig).routeResult).toMatchObject({
      assignmentMode: "staff_confirmed",
      decision: "held",
      routeTargetKey: "staff_review",
      holdReasonKey: "urgent_or_sensitive",
      defaultStatus: "Escalated"
    });
  });

  it("rejects status overrides that contradict the route decision", () => {
    const routedInput = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "service_job_request",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" }
      ],
      status: "Needs Info",
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(() => computeQualificationDraft(routedInput, genericOperationsDemoConfig)).toThrow(
      /Routed inquiries/
    );

    const heldInput = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "project_inquiry",
      fields: [],
      status: "Assigned",
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(() => computeQualificationDraft(heldInput, genericOperationsDemoConfig)).toThrow(
      /Held inquiries/
    );
  });

  it("bounds structured field values and omits blank optional fields", () => {
    expect(() =>
      qualificationInputSchema.parse({
        inquiryId: "inquiry-1",
        primaryCategoryKey: "service_job_request",
        fields: [{ fieldKey: "customer_or_organization", value: "x".repeat(501) }],
        actorType: "staff",
        actorId: "demo-staff"
      })
    ).toThrow();

    const input = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "service_job_request",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" },
        { fieldKey: "available_documents_or_media", value: "" }
      ],
      actorType: "staff",
      actorId: "demo-staff"
    });
    const draft = computeQualificationDraft(input, genericOperationsDemoConfig);

    expect(draft.qualification.fields.map((field) => field.fieldKey)).not.toContain(
      "available_documents_or_media"
    );
  });

  it("validates deterministic hold reasons against the snapshotted config", () => {
    const input = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "project_inquiry",
      fields: [],
      actorType: "staff",
      actorId: "demo-staff"
    });

    expect(() =>
      computeQualificationDraft(input, {
        ...genericOperationsDemoConfig,
        holdReasons: genericOperationsDemoConfig.holdReasons.filter(
          (reason) => reason.key !== "missing_required_fields"
        )
      })
    ).toThrow(/deterministic holdReasonKey/);
  });

  it("holds complete inquiries when no configured route rule matches", () => {
    const input = qualificationInputSchema.parse({
      inquiryId: "inquiry-1",
      primaryCategoryKey: "service_job_request",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" }
      ],
      actorType: "staff",
      actorId: "demo-staff"
    });
    const draft = computeQualificationDraft(
      input,
      {
        ...genericOperationsDemoConfig,
        routingRules: genericOperationsDemoConfig.routingRules.filter(
          (rule) => rule.categoryKey !== "service_job_request"
        )
      }
    );

    expect(draft.routeResult).toMatchObject({
      decision: "held",
      holdReasonKey: "no_route_match",
      routeTargetKey: null,
      defaultStatus: "Ready for Review"
    });
  });
});
