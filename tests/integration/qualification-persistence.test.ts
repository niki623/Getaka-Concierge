import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { PrismaInquiryRepository } from "../../src/server/inquiries/repository";
import { createInquiryFromCaptureInput } from "../../src/server/inquiries/service";
import { PrismaQualificationRepository } from "../../src/server/qualification/repository";
import { saveManualQualification } from "../../src/server/qualification/service";
import { PrismaInquiryEventRepository } from "../../src/server/status-audit/repository";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeWithPostgres = testDatabaseUrl ? describe : describe.skip;

describeWithPostgres("qualification Prisma/PostgreSQL persistence contract", () => {
  let prisma: PrismaClient;
  let configRepository: PrismaConfigurationRepository;
  let inquiryRepository: PrismaInquiryRepository;
  let eventRepository: PrismaInquiryEventRepository;
  let qualificationRepository: PrismaQualificationRepository;

  beforeAll(() => {
    prisma = new PrismaClient({
      datasources: {
        db: {
          url: testDatabaseUrl ?? ""
        }
      }
    });
    configRepository = new PrismaConfigurationRepository(prisma);
    inquiryRepository = new PrismaInquiryRepository(prisma);
    eventRepository = new PrismaInquiryEventRepository(prisma);
    qualificationRepository = new PrismaQualificationRepository(prisma);
  });

  beforeEach(async () => {
    await prisma.inquiryQualificationField.deleteMany();
    await prisma.inquiryRouteResult.deleteMany();
    await prisma.inquiryQualification.deleteMany();
    await prisma.inquiryEvent.deleteMany();
    await prisma.attachmentReference.deleteMany();
    await prisma.inquiry.deleteMany();
    await prisma.businessConfigVersion.deleteMany();
    await prisma.businessConfig.deleteMany();
    await seedBusinessConfigurations(configRepository);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("persists qualification, field values, route result, status, and audit events together", async () => {
    const result = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need a service visit next week"
      },
      { inquiryRepository, configRepository, eventRepository }
    );

    const saved = await saveManualQualification(
      {
        inquiryId: result.inquiry.id,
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
        actorId: "demo-staff",
        note: "Internal qualification note."
      },
      { inquiryRepository, configRepository, eventRepository, qualificationRepository }
    );
    const row = await prisma.inquiry.findUniqueOrThrow({
      include: {
        qualification: { include: { fields: true } },
        routeResults: true,
        events: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }] }
      },
      where: { id: result.inquiry.id }
    });

    expect(saved.inquiry.status).toBe("Assigned");
    expect(row.status).toBe("Assigned");
    expect(row.qualification).toMatchObject({
      primaryCategoryKey: "service_job_request",
      missingFieldKeys: [],
      currentRouteResultId: saved.routeResult.id
    });
    expect(row.qualification?.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fieldKey: "contact_details",
          value: "mara@example.com",
          isRequired: true,
          isMissing: false
        })
      ])
    );
    expect(row.routeResults).toEqual([
      expect.objectContaining({
        id: saved.routeResult.id,
        decision: "routed",
        routeTargetKey: "service_operations",
        assignmentMode: "rule_based"
      })
    ]);
    expect(row.events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "manual_qualification_saved",
      "route_decided",
      "status_changed"
    ]);
  });
});
