import { describe, expect, it } from "vitest";
import { InMemoryConfigurationRepository } from "../configuration/repository";
import { seedBusinessConfigurations } from "../configuration/service";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { createInquiryFromCaptureInput } from "../inquiries/service";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  InquiryEventRepository
} from "../status-audit/types";
import { InMemoryQualificationRepository } from "./repository";
import {
  QualificationConflictError,
  QualificationNotFoundError,
  QualificationValidationError,
  saveManualQualification
} from "./service";
import type { SaveManualQualificationPayload } from "./schema";
import type {
  PersistQualificationInput,
  SaveWithEventsOptions
} from "./types";

describe("manual qualification service", () => {
  it("saves a complete manual qualification with rule-based route and audit events", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    const result = await saveManualQualification(
      {
        inquiryId: inquiry.id,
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
        suggestedNextAction: "Assign for service triage.",
        actorType: "staff",
        actorId: "demo-staff",
        note: "Internal qualification note."
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result.inquiry.status).toBe("Assigned");
    expect(result.qualification).toMatchObject({
      inquiryId: inquiry.id,
      primaryCategoryKey: "service_job_request",
      missingFieldKeys: [],
      suggestedNextAction: "Assign for service triage."
    });
    expect(result.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "service_operations",
      assignmentMode: "rule_based"
    });
    expect(events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "manual_qualification_saved",
      "route_decided",
      "status_changed"
    ]);
    expect(events[2].metadata).toMatchObject({
      actorType: "staff",
      actorId: "demo-staff",
      note: "Internal qualification note.",
      changes: expect.arrayContaining([
        expect.objectContaining({
          field: "primaryCategoryKey",
          previousValue: null,
          newValue: "service_job_request"
        })
      ])
    });
  });

  it("holds incomplete inquiries with missing required fields without treating hold as status", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a project quote");

    const result = await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "project_inquiry",
        fields: [
          { fieldKey: "customer_or_organization", value: "Acme" },
          { fieldKey: "contact_details", value: "mara@example.com" },
          { fieldKey: "site_or_location", value: "Warehouse 2" }
        ],
        actorType: "staff",
        actorId: "demo-staff"
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });

    expect(result.inquiry.status).toBe("Needs Info");
    expect(result.routeResult).toMatchObject({
      decision: "held",
      holdReasonKey: "missing_required_fields",
      assignmentMode: "rule_based"
    });
    expect(result.qualification.missingFieldKeys).toContain("needs_or_issue_description");
    expect(events.map((event) => event.eventType)).toContain("hold_created");
  });

  it("records manual routes, staff-confirmed overrides, and human escalation holds", async () => {
    const manualDependencies = await createDependencies();
    const manualInquiry = await createInquiry(
      manualDependencies,
      "Need a service visit next week"
    );
    const manual = await saveManualQualification(
      {
        inquiryId: manualInquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        routeTargetKey: "general_intake",
        ownerId: "owner-1",
        assignmentMode: "manual",
        actorType: "staff"
      },
      manualDependencies
    );

    expect(manual.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "general_intake",
      ownerId: "owner-1",
      assignmentMode: "manual"
    });

    const confirmedDependencies = await createDependencies();
    const confirmedInquiry = await createInquiry(
      confirmedDependencies,
      "Need a service visit next week"
    );
    const confirmed = await saveManualQualification(
      {
        inquiryId: confirmedInquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        routeTargetKey: "staff_review",
        assignmentMode: "staff_confirmed",
        actorType: "staff"
      },
      confirmedDependencies
    );

    expect(confirmed.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "staff_review",
      assignmentMode: "staff_confirmed"
    });

    const escalationDependencies = await createDependencies();
    const escalationInquiry = await createInquiry(
      escalationDependencies,
      "This needs urgent human review"
    );
    const escalation = await saveManualQualification(
      {
        inquiryId: escalationInquiry.id,
        primaryCategoryKey: "human_escalation",
        fields: [],
        actorType: "staff"
      },
      escalationDependencies
    );

    expect(escalation.inquiry.status).toBe("Escalated");
    expect(escalation.routeResult).toMatchObject({
      decision: "held",
      routeTargetKey: "staff_review",
      holdReasonKey: "urgent_or_sensitive",
      assignmentMode: "rule_based"
    });
  });

  it("rejects not-found, stale, and unknown config values without writes", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    await expect(
      saveManualQualification(
        {
          inquiryId: "missing-inquiry",
          primaryCategoryKey: "service_job_request",
          fields: [],
          actorType: "staff"
        },
        dependencies
      )
    ).rejects.toBeInstanceOf(QualificationNotFoundError);

    const invalidPayloads: Array<Partial<SaveManualQualificationPayload>> = [
      {
        primaryCategoryKey: "repair_request",
        fields: []
      },
      {
        primaryCategoryKey: "service_job_request",
        secondaryTagKeys: ["repair_request"],
        fields: completeServiceJobFields()
      },
      {
        primaryCategoryKey: "service_job_request",
        fields: [{ fieldKey: "property_type", value: "Condo" }]
      },
      {
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        routeTargetKey: "dispatch_queue",
        assignmentMode: "manual"
      },
      {
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        holdReasonKey: "home_only_hold",
        assignmentMode: "manual"
      }
    ];

    for (const invalidPayload of invalidPayloads) {
      await expect(
        saveManualQualification(
          {
            inquiryId: inquiry.id,
            actorType: "staff",
            ...invalidPayload
          } as SaveManualQualificationPayload,
          dependencies
        )
      ).rejects.toBeInstanceOf(QualificationValidationError);
    }
    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();

    const saved = await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "project_inquiry",
        fields: [],
        actorType: "staff"
      },
      dependencies
    );
    await expect(
      saveManualQualification(
        {
          inquiryId: inquiry.id,
          primaryCategoryKey: "project_inquiry",
          fields: [],
          actorType: "staff",
          expectedQualificationUpdatedAt: new Date(
            saved.qualification.updatedAt.getTime() - 1_000
          ).toISOString()
        },
        dependencies
      )
    ).rejects.toBeInstanceOf(QualificationConflictError);
  });

  it("rejects saves when the expected timestamp becomes stale during persistence", async () => {
    const qualificationRepository = new RacingQualificationRepository();
    const dependencies = await createDependencies({ qualificationRepository });
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");
    const saved = await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: completeServiceJobFields(),
        actorType: "staff"
      },
      dependencies
    );

    qualificationRepository.raceBeforeNextSave = true;

    await expect(
      saveManualQualification(
        {
          inquiryId: inquiry.id,
          primaryCategoryKey: "service_job_request",
          fields: completeServiceJobFields(),
          actorType: "staff",
          expectedQualificationUpdatedAt: saved.qualification.updatedAt.toISOString()
        },
        dependencies
      )
    ).rejects.toBeInstanceOf(QualificationConflictError);
  });

  it("audits structured field state changes and removals", async () => {
    const dependencies = await createDependencies();
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");
    const saved = await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: [
          ...completeServiceJobFields(),
          { fieldKey: "available_documents_or_media", value: "attachment-ref-1" }
        ],
        actorType: "staff"
      },
      dependencies
    );

    await saveManualQualification(
      {
        inquiryId: inquiry.id,
        primaryCategoryKey: "service_job_request",
        fields: [
          { fieldKey: "customer_or_organization", value: "Acme" },
          { fieldKey: "contact_details", isMissing: true },
          { fieldKey: "site_or_location", value: "Warehouse 2" },
          { fieldKey: "needs_or_issue_description", value: "Inspection" },
          { fieldKey: "timeline_or_urgency", value: "Next week" },
          { fieldKey: "preferred_follow_up_channel", value: "Email" }
        ],
        actorType: "staff",
        expectedQualificationUpdatedAt: saved.qualification.updatedAt.toISOString()
      },
      dependencies
    );
    const events = await dependencies.eventRepository.list({ inquiryId: inquiry.id });
    const qualificationEvents = events.filter(
      (event) => event.eventType === "manual_qualification_saved"
    );
    const changes = qualificationEvents.at(-1)?.metadata.changes;

    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "field",
          fieldKey: "contact_details",
          previousValue: expect.objectContaining({
            value: "mara@example.com",
            valueMode: "provided",
            isMissing: false
          }),
          newValue: expect.objectContaining({
            value: null,
            valueMode: "missing",
            isMissing: true
          })
        }),
        expect.objectContaining({
          field: "field",
          fieldKey: "available_documents_or_media",
          previousValue: expect.objectContaining({
            value: "attachment-ref-1",
            valueMode: "provided"
          }),
          newValue: null
        })
      ])
    );
  });

  it("rolls back qualification and status when audit persistence fails", async () => {
    const dependencies = await createDependencies({
      eventRepository: new FailingEventRepository()
    });
    const inquiry = await createInquiry(dependencies, "Need a service visit next week");

    await expect(
      saveManualQualification(
        {
          inquiryId: inquiry.id,
          primaryCategoryKey: "project_inquiry",
          fields: [],
          actorType: "staff"
        },
        dependencies
      )
    ).rejects.toThrow("audit failed");

    expect(await dependencies.qualificationRepository.findByInquiryId(inquiry.id)).toBeNull();
    expect((await dependencies.inquiryRepository.findById(inquiry.id))?.status).toBe("New");
  });
});

type QualificationTestDependencies = {
  configRepository: InMemoryConfigurationRepository;
  inquiryRepository: InMemoryInquiryRepository;
  eventRepository: InquiryEventRepository;
  qualificationRepository: InMemoryQualificationRepository;
};

async function createDependencies(
  overrides: Partial<QualificationTestDependencies> = {}
): Promise<QualificationTestDependencies> {
  const configRepository = new InMemoryConfigurationRepository();
  await seedBusinessConfigurations(configRepository);

  return {
    configRepository,
    inquiryRepository: new InMemoryInquiryRepository(),
    eventRepository: new InMemoryInquiryEventRepository(),
    qualificationRepository: new InMemoryQualificationRepository(),
    ...overrides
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

async function createInquiry(
  dependencies: QualificationTestDependencies,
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

class FailingEventRepository implements InquiryEventRepository {
  private readonly delegate = new InMemoryInquiryEventRepository();

  async createMany(inputs: CreateInquiryEventRepositoryInput[]) {
    if (
      inputs.some((input) =>
        ["manual_qualification_saved", "route_decided", "hold_created", "status_changed"].includes(
          input.eventType
        )
      )
    ) {
      throw new Error("audit failed");
    }

    return this.delegate.createMany(inputs);
  }

  async list(): Promise<InquiryEventRecord[]> {
    return this.delegate.list();
  }
}

class RacingQualificationRepository extends InMemoryQualificationRepository {
  raceBeforeNextSave = false;

  async saveSnapshotWithEvents(input: PersistQualificationInput, options: SaveWithEventsOptions) {
    if (this.raceBeforeNextSave) {
      this.raceBeforeNextSave = false;
      await new Promise((resolve) => setTimeout(resolve, 1));
      await super.saveSnapshot(input);
    }

    return super.saveSnapshotWithEvents(input, options);
  }
}
