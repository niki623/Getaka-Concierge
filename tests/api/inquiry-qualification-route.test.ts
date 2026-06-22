import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import * as qualificationRoute from "../../src/app/api/inquiries/[inquiryId]/qualification/route";
import { InMemoryConfigurationRepository } from "../../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../../src/server/configuration/service";
import { InMemoryInquiryRepository } from "../../src/server/inquiries/repository";
import {
  resetInquiryServiceDependenciesForTests,
  setInquiryServiceDependenciesForTests
} from "../../src/server/inquiries/service";
import { InMemoryQualificationRepository } from "../../src/server/qualification/repository";
import {
  resetQualificationServiceDependenciesForTests,
  setQualificationServiceDependenciesForTests
} from "../../src/server/qualification/service";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";

describe("GET and PUT /api/inquiries/[inquiryId]/qualification", () => {
  let inquiryRepository: InMemoryInquiryRepository;
  let qualificationRepository: InMemoryQualificationRepository;
  let eventRepository: InMemoryInquiryEventRepository;

  beforeEach(async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    inquiryRepository = new InMemoryInquiryRepository();
    qualificationRepository = new InMemoryQualificationRepository();
    eventRepository = new InMemoryInquiryEventRepository();
    const dependencies = {
      configRepository,
      inquiryRepository,
      eventRepository,
      qualificationRepository
    };

    setInquiryServiceDependenciesForTests(dependencies);
    setQualificationServiceDependenciesForTests(dependencies);
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
    resetQualificationServiceDependenciesForTests();
  });

  it("saves and returns current manual qualification with safe actor defaults", async () => {
    const inquiry = await createInquiry();
    const response = await putQualification(inquiry.id, {
      primaryCategoryKey: "service_job_request",
      fields: [
        { fieldKey: "customer_or_organization", value: "Acme" },
        { fieldKey: "contact_details", value: "mara@example.com" },
        { fieldKey: "site_or_location", value: "Warehouse 2" },
        { fieldKey: "needs_or_issue_description", value: "Inspection" },
        { fieldKey: "timeline_or_urgency", value: "Next week" },
        { fieldKey: "preferred_follow_up_channel", value: "Email" }
      ],
      actorType: "channel",
      actorId: "forged-staff",
      actorLabel: "Forged Staff",
      suggestedNextAction: "Assign for service triage."
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.inquiry.status).toBe("Assigned");
    expect(body.qualification).toMatchObject({
      inquiryId: inquiry.id,
      actorType: "staff",
      actorId: "demo-staff",
      actorLabel: "Demo staff",
      primaryCategoryKey: "service_job_request"
    });
    expect(body.routeResult).toMatchObject({
      decision: "routed",
      routeTargetKey: "service_operations",
      assignmentMode: "rule_based"
    });

    const getResponse = await qualificationRoute.GET(new Request("http://test.local"), {
      params: Promise.resolve({ inquiryId: inquiry.id })
    });
    const getBody = await getResponse.json();

    expect(getResponse.status).toBe(200);
    expect(getBody.qualification.currentRouteResultId).toBe(body.routeResult.id);
  });

  it("maps validation, missing inquiry, and stale-save conflicts to safe responses", async () => {
    const inquiry = await createInquiry();

    await expectStatus(
      putQualification(inquiry.id, {
        primaryCategoryKey: "repair_request",
        fields: []
      }),
      400
    );
    await expectStatus(
      putQualification("missing-inquiry", {
        primaryCategoryKey: "service_job_request",
        fields: []
      }),
      404
    );

    const firstResponse = await putQualification(inquiry.id, {
      primaryCategoryKey: "project_inquiry",
      fields: []
    });
    const firstBody = await firstResponse.json();

    await expectStatus(
      putQualification(inquiry.id, {
        primaryCategoryKey: "project_inquiry",
        fields: [],
        expectedQualificationUpdatedAt: new Date(
          new Date(firstBody.qualification.updatedAt).getTime() - 1_000
        ).toISOString()
      }),
      409
    );
  });

  it("keeps root inquiry mutations limited to existing GET and POST behavior", async () => {
    expect("PUT" in inquiriesRoute).toBe(false);
  });
});

async function createInquiry() {
  const response = await inquiriesRoute.POST(
    new Request("http://test.local/api/inquiries", {
      method: "POST",
      body: JSON.stringify({
        source: "manual_entry",
        channel: "demo",
        senderName: "Mara",
        originalMessage: "Need help with a service visit"
      })
    })
  );
  const body = await response.json();

  return body.inquiry as { id: string };
}

function putQualification(inquiryId: string, body: Record<string, unknown>) {
  return qualificationRoute.PUT(
    new Request(`http://test.local/api/inquiries/${inquiryId}/qualification`, {
      method: "PUT",
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ inquiryId }) }
  );
}

async function expectStatus(responsePromise: Promise<Response>, status: number) {
  const response = await responsePromise;
  const body = await response.json();

  expect(response.status).toBe(status);
  expect(body.error).toEqual(expect.any(String));
}
