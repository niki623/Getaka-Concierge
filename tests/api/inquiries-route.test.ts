import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as inquiriesRoute from "../../src/app/api/inquiries/route";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "../../src/server/configuration/seed-data";
import { InMemoryConfigurationRepository } from "../../src/server/configuration/repository";
import {
  createBusinessConfigVersion,
  seedBusinessConfigurations
} from "../../src/server/configuration/service";
import { InMemoryInquiryRepository } from "../../src/server/inquiries/repository";
import {
  resetInquiryServiceDependenciesForTests,
  setInquiryServiceDependenciesForTests
} from "../../src/server/inquiries/service";
import { InMemoryInquiryEventRepository } from "../../src/server/status-audit/repository";

describe("GET and POST /api/inquiries", () => {
  let eventRepository: InMemoryInquiryEventRepository;

  beforeEach(async () => {
    const configRepository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(configRepository);
    eventRepository = new InMemoryInquiryEventRepository();
    setInquiryServiceDependenciesForTests({
      configRepository,
      inquiryRepository: new InMemoryInquiryRepository(),
      eventRepository
    });
  });

  afterEach(() => {
    resetInquiryServiceDependenciesForTests();
  });

  it("creates schema-valid unique inquiries and returns them newest first", async () => {
    const firstResponse = await postInquiry({
      source: "manual_entry",
      channel: "demo",
      senderName: "Mara",
      originalMessage: "Need help with a job next week",
      receivedAt: "2026-06-17T08:30:00.000Z"
    });
    const secondResponse = await postInquiry({
      source: "messenger_webhook",
      channel: "messenger",
      senderIdentifier: "psid-123",
      channelMessageId: "mid-unique-1",
      originalMessage: "Can someone give me a quote?",
      receivedAt: "2026-06-17T09:30:00.000Z"
    });

    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(201);

    const body = await secondResponse.json();
    expect(body.duplicate).toMatchObject({
      disposition: "created_unique",
      matchType: "none"
    });
    expect(body.inquiry.status).toBe("New");
    expect(body.inquiry.processingStatus).toBe("Pending");
    expect(body.inquiry.duplicateCheckStatus).toBe("Unique");
    expect(body.inquiry.businessConfigKey).toBe("generic-operations-demo");
    expect(body.inquiry.normalizedMessage).toBe("Can someone give me a quote?");
    expect(body.inquiry.attachmentReferences).toEqual([]);
    expect(
      (await eventRepository.list({ inquiryId: body.inquiry.id })).map(
        (event) => event.eventType
      )
    ).toEqual(["message_received", "inquiry_created"]);

    const getResponse = await inquiriesRoute.GET();
    const getBody = await getResponse.json();

    expect(getResponse.status).toBe(200);
    expect(
      getBody.inquiries.map((inquiry: { originalMessage: string }) => inquiry.originalMessage)
    ).toEqual(["Can someone give me a quote?", "Need help with a job next week"]);
  });

  it("returns 200 and the existing inquiry for exact channel message id retries", async () => {
    const firstResponse = await postInquiry({
      source: "messenger_webhook",
      channel: "messenger",
      senderIdentifier: "psid-123",
      channelMessageId: "mid-duplicate-1",
      originalMessage: "Need help with a job next week",
      receivedAt: "2026-06-17T08:30:00.000Z"
    });
    const secondResponse = await postInquiry({
      source: "messenger_webhook",
      channel: "messenger",
      senderIdentifier: "psid-123",
      channelMessageId: "mid-duplicate-1",
      originalMessage: "Retried payload text should not overwrite",
      receivedAt: "2026-06-17T09:00:00.000Z"
    });

    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(200);

    const firstBody = await firstResponse.json();
    const secondBody = await secondResponse.json();

    expect(secondBody.inquiry.id).toBe(firstBody.inquiry.id);
    expect(secondBody.inquiry.originalMessage).toBe("Need help with a job next week");
    expect(secondBody.duplicate).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: firstBody.inquiry.id
    });
    const exactEvents = await eventRepository.list({ inquiryId: firstBody.inquiry.id });

    expect(exactEvents.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "message_received",
      "duplicate_detected"
    ]);
    expect(exactEvents[3].metadata).toMatchObject({
      disposition: "existing_returned",
      matchType: "channel_message_id",
      matchedInquiryId: firstBody.inquiry.id,
      channel: "messenger",
      channelMessageId: "mid-duplicate-1",
      matchedOn: ["channel", "channel_message_id"]
    });

    const getResponse = await inquiriesRoute.GET();
    const getBody = await getResponse.json();

    expect(getBody.inquiries).toHaveLength(1);
  });

  it("creates duplicate candidates without silently discarding no-id retries", async () => {
    const firstResponse = await postInquiry({
      source: "manual_entry",
      channel: "demo",
      senderIdentifier: "sender-1",
      originalMessage: "Need   help with a job next week",
      receivedAt: "2026-06-17T08:30:00.000Z"
    });
    const secondResponse = await postInquiry({
      source: "manual_entry",
      channel: "demo",
      senderIdentifier: "sender-1",
      originalMessage: "Need help with a job next week",
      receivedAt: "2026-06-17T09:00:00.000Z"
    });

    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(201);

    const firstBody = await firstResponse.json();
    const secondBody = await secondResponse.json();

    expect(secondBody.inquiry.id).not.toBe(firstBody.inquiry.id);
    expect(secondBody.inquiry.duplicateCheckStatus).toBe("DuplicateCandidate");
    expect(secondBody.duplicate).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchType: "sender_normalized_message_window",
      matchedInquiryId: firstBody.inquiry.id,
      reason: "duplicate_suspected"
    });
    const candidateEvents = await eventRepository.list({
      inquiryId: secondBody.inquiry.id
    });

    expect(candidateEvents.map((event) => event.eventType)).toEqual([
      "message_received",
      "inquiry_created",
      "duplicate_suspected"
    ]);
    expect(candidateEvents[2].metadata).toMatchObject({
      disposition: "duplicate_candidate_created",
      matchType: "sender_normalized_message_window",
      candidateInquiryId: secondBody.inquiry.id,
      matchedInquiryId: firstBody.inquiry.id,
      reason: "duplicate_suspected",
      windowMs: 86_400_000,
      channel: "demo",
      matchedOn: [
        "channel",
        "sender_identity",
        "normalized_message_hash",
        "received_at_window"
      ]
    });
  });

  it("round-trips reference-only attachment metadata", async () => {
    const postResponse = await postInquiry({
      source: "manual_entry",
      channel: "demo",
      senderName: "Mara",
      originalMessage: "Need help with a site visit",
      receivedAt: "2026-06-17T08:30:00.000Z",
      attachmentReferences: [
        {
          type: "photo",
          label: "site image",
          notes: "customer mentioned photos"
        }
      ]
    });

    expect(postResponse.status).toBe(201);
    const postBody = await postResponse.json();

    expect(postBody.inquiry.normalizedMessage).toBe("Need help with a site visit");
    expect(postBody.inquiry.attachmentReferences).toEqual([
      expect.objectContaining({
        type: "photo",
        label: "site image",
        notes: "customer mentioned photos",
        contentProcessed: false
      })
    ]);

    const getResponse = await inquiriesRoute.GET();
    const getBody = await getResponse.json();

    expect(getBody.inquiries[0].attachmentReferences).toEqual([
      expect.objectContaining({
        type: "photo",
        label: "site image",
        contentProcessed: false
      })
    ]);
  });

  it("returns safe client errors for invalid payloads and config failures", async () => {
    await expectStatus(
      postInquiry({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "   "
      }),
      400
    );

    await expectStatus(
      postInquiry({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        attachmentReferences: [{ type: "photo", contentProcessed: true }]
      }),
      400
    );

    await expectStatus(
      postInquiry({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        attachmentReferences: Array.from({ length: 11 }, () => ({ type: "photo" }))
      }),
      400
    );

    await expectStatus(
      postInquiry({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        businessConfigKey: "missing-demo",
        businessConfigVersion: "1.0.0"
      }),
      404
    );

    const inactiveConfigRepository = new InMemoryConfigurationRepository();
    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        isActive: false,
        isDefault: false
      },
      inactiveConfigRepository
    );
    setInquiryServiceDependenciesForTests({
      configRepository: inactiveConfigRepository,
      inquiryRepository: new InMemoryInquiryRepository(),
      eventRepository
    });

    await expectStatus(
      postInquiry({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello",
        businessConfigKey: "generic-operations-demo",
        businessConfigVersion: "1.0.0"
      }),
      409
    );

    const noDefaultConfigRepository = new InMemoryConfigurationRepository();
    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        isActive: true,
        isDefault: false
      },
      noDefaultConfigRepository
    );
    setInquiryServiceDependenciesForTests({
      configRepository: noDefaultConfigRepository,
      inquiryRepository: new InMemoryInquiryRepository(),
      eventRepository
    });

    await expectStatus(
      postInquiry({
        source: "manual_entry",
        channel: "demo",
        originalMessage: "Hello"
      }),
      409
    );
    expect(await eventRepository.list()).toHaveLength(0);
  });

  it("does not expose unsupported mutation handlers", () => {
    expect("PATCH" in inquiriesRoute).toBe(false);
    expect("PUT" in inquiriesRoute).toBe(false);
    expect("DELETE" in inquiriesRoute).toBe(false);
  });
});

function postInquiry(payload: unknown) {
  return inquiriesRoute.POST(
    new Request("http://localhost/api/inquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    })
  );
}

async function expectStatus(responsePromise: Promise<Response>, status: number) {
  const response = await responsePromise;
  const body = await response.json();

  expect(response.status).toBe(status);
  expect(body.error).toEqual(expect.any(String));
}
