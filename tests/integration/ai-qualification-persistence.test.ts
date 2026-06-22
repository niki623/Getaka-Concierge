import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaAiQualificationRepository } from "../../src/server/ai-enrichment/repository";
import {
  AI_QUALIFICATION_CONTRACT_VERSION,
  type AiQualificationOutput
} from "../../src/server/ai-enrichment/schema";
import { validateAndSaveAiQualificationOutput } from "../../src/server/ai-enrichment/service";
import { PrismaConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { PrismaInquiryRepository } from "../../src/server/inquiries/repository";
import { createInquiryFromCaptureInput } from "../../src/server/inquiries/service";
import { PrismaQualificationRepository } from "../../src/server/qualification/repository";
import { PrismaInquiryEventRepository } from "../../src/server/status-audit/repository";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeWithPostgres = testDatabaseUrl ? describe : describe.skip;

describeWithPostgres("AI qualification Prisma/PostgreSQL persistence contract", () => {
  let prisma: PrismaClient;
  let configRepository: PrismaConfigurationRepository;
  let inquiryRepository: PrismaInquiryRepository;
  let eventRepository: PrismaInquiryEventRepository;
  let qualificationRepository: PrismaQualificationRepository;
  let aiQualificationRepository: PrismaAiQualificationRepository;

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
    aiQualificationRepository = new PrismaAiQualificationRepository(prisma);
  });

  beforeEach(async () => {
    await prisma.inquiryAiQualificationResult.deleteMany();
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

  it("persists accepted and rejected AI results with audit events separate from canonical qualification", async () => {
    const result = await createInquiryFromCaptureInput(
      {
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need a service visit next week"
      },
      { inquiryRepository, configRepository, eventRepository }
    );

    const accepted = await validateAndSaveAiQualificationOutput(
      {
        inquiryId: result.inquiry.id,
        candidateOutput: validAiQualificationOutput(),
        candidateSource: "test_fixture"
      },
      { inquiryRepository, configRepository, eventRepository, aiQualificationRepository }
    );
    const rejected = await validateAndSaveAiQualificationOutput(
      {
        inquiryId: result.inquiry.id,
        candidateOutput: {
          ...validAiQualificationOutput(),
          primaryCategoryKey: "repair_request"
        },
        candidateSource: "test_fixture"
      },
      { inquiryRepository, configRepository, eventRepository, aiQualificationRepository }
    );
    const row = await prisma.inquiry.findUniqueOrThrow({
      include: {
        aiQualificationResults: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
        qualification: true,
        routeResults: true,
        events: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }] }
      },
      where: { id: result.inquiry.id }
    });

    expect(accepted.aiQualification.validationStatus).toBe("accepted");
    expect(rejected.aiQualification).toMatchObject({
      validationStatus: "rejected",
      failureReason: "unknown_config_key"
    });
    expect(row.status).toBe("Ready for Review");
    expect(row.qualification).toBeNull();
    expect(row.routeResults).toEqual([]);
    expect(row.aiQualificationResults.map((item) => item.validationStatus)).toEqual([
      "accepted",
      "rejected"
    ]);
    expect(row.events.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "ai_qualification_validated",
      "ai_qualification_rejected",
      "status_changed"
    ]);
    expect(await qualificationRepository.findByInquiryId(result.inquiry.id)).toBeNull();
  });
});

function validAiQualificationOutput(): AiQualificationOutput {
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
    }
  };
}
