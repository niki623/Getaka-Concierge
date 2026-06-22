import { describe, expect, it } from "vitest";
import { AI_QUALIFICATION_CONTRACT_VERSION } from "./schema";
import { InMemoryAiQualificationRepository } from "./repository";
import { InMemoryInquiryRepository } from "../inquiries/repository";
import { InMemoryInquiryEventRepository } from "../status-audit/repository";
import type { PersistAiQualificationResultInput } from "./types";
import type {
  CreateInquiryEventRepositoryInput,
  InquiryEventRecord,
  InquiryEventRepository,
  ListInquiryEventsFilter
} from "../status-audit/types";

describe("AI qualification repository", () => {
  it("persists accepted AI suggestions and returns the newest current result", async () => {
    const repository = new InMemoryAiQualificationRepository();

    const first = await repository.saveResult(buildPersistInput());
    const second = await repository.saveResult(
      buildPersistInput({
        primaryCategoryKey: "project_inquiry",
        confidence: 0.81,
        suggestedRoute: {
          routeTargetKey: "project_account_intake",
          reason: "Project category route target.",
          confidence: 0.78
        }
      })
    );
    const current = await repository.findCurrentByInquiryId("inquiry-1");
    const history = await repository.listByInquiryId("inquiry-1");

    expect(first.id).not.toBe(second.id);
    expect(second.createdAt.getTime()).toBeGreaterThan(first.createdAt.getTime());
    expect(current).toMatchObject({
      id: second.id,
      inquiryId: "inquiry-1",
      validationStatus: "accepted",
      primaryCategoryKey: "project_inquiry",
      suggestedRoute: expect.objectContaining({
        routeTargetKey: "project_account_intake"
      })
    });
    expect(history.map((result) => result.id)).toEqual([first.id, second.id]);
  });

  it("persists bounded rejection records separately from accepted suggestions", async () => {
    const repository = new InMemoryAiQualificationRepository();

    const rejected = await repository.saveResult(
      buildPersistInput({
        validationStatus: "rejected",
        primaryCategoryKey: null,
        secondaryTagKeys: [],
        extractedFields: [],
        missingFieldKeys: [],
        confidence: null,
        confidenceRationale: null,
        riskFlags: [],
        suggestedRoute: null,
        aiHumanReviewRequired: null,
        enforcedHumanReviewRequired: true,
        suggestedNextStep: null,
        failureReason: "schema_validation_failed",
        validationIssues: [
          {
            path: "primaryCategoryKey",
            message: "Required"
          }
        ]
      })
    );

    expect(rejected).toMatchObject({
      validationStatus: "rejected",
      failureReason: "schema_validation_failed",
      enforcedHumanReviewRequired: true,
      validationIssues: [
        {
          path: "primaryCategoryKey",
          message: "Required"
        }
      ]
    });
  });

  it("defensively clones stored JSON suggestion details", async () => {
    const repository = new InMemoryAiQualificationRepository();
    const saved = await repository.saveResult(buildPersistInput());

    saved.extractedFields[0].value = "mutated";
    saved.riskFlags.push({
      riskKey: "low_confidence_review",
      holdReasonKey: "low_confidence",
      severity: "low",
      evidence: "mutated"
    });

    const stored = await repository.findCurrentByInquiryId("inquiry-1");

    expect(stored?.extractedFields[0].value).toBe("Acme");
    expect(stored?.riskFlags).toEqual([]);
  });

  it("rejects result records with invalid accepted/rejected state before storing", async () => {
    const repository = new InMemoryAiQualificationRepository();

    await expect(
      repository.saveResult(
        buildPersistInput({
          validationStatus: "rejected",
          primaryCategoryKey: "service_job_request",
          failureReason: "schema_validation_failed",
          validationIssues: [{ path: "$", message: "Invalid output." }],
          enforcedHumanReviewRequired: true
        })
      )
    ).rejects.toThrow();

    await expect(repository.listByInquiryId("inquiry-1")).resolves.toEqual([]);
  });

  it("rejects guarded saves when the current result changed before the atomic save", async () => {
    const repository = new InMemoryAiQualificationRepository();
    const inquiryRepository = new InMemoryInquiryRepository();
    const eventRepository = new InMemoryInquiryEventRepository();
    const source = await repository.saveResult(buildPersistInput({ id: "source-result" }));
    await repository.saveResult(buildPersistInput({ id: "newer-result" }));

    await expect(
      repository.saveResultWithEvents(
        buildPersistInput({ id: "stale-guidance-result" }),
        {
          inquiryRepository,
          eventRepository,
          events: [],
          expectedCurrentResultId: source.id
        }
      )
    ).rejects.toThrow("current AI result changed");
    await expect(repository.listByInquiryId("inquiry-1")).resolves.toHaveLength(2);
  });

  it("rolls back accepted AI results when atomic event persistence fails", async () => {
    const repository = new InMemoryAiQualificationRepository();
    const inquiryRepository = new InMemoryInquiryRepository();

    await expect(
      repository.saveResultWithEvents(
        buildPersistInput({ id: "accepted-result-with-failing-event" }),
        {
          inquiryRepository,
          eventRepository: new FailingInquiryEventRepository(),
          events: [buildAiQualificationValidatedEvent("accepted-result-with-failing-event")]
        }
      )
    ).rejects.toThrow("event write failed");
    await expect(repository.listByInquiryId("inquiry-1")).resolves.toEqual([]);
  });
});

function buildPersistInput(
  overrides: Partial<PersistAiQualificationResultInput> = {}
): PersistAiQualificationResultInput {
  const base: PersistAiQualificationResultInput = {
    inquiryId: "inquiry-1",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
    validationStatus: "accepted",
    primaryCategoryKey: "service_job_request",
    secondaryTagKeys: ["project_inquiry"],
    extractedFields: [
      {
        fieldKey: "customer_or_organization",
        value: "Acme",
        valueMode: "provided",
        confidence: 0.93,
        sourceText: "Acme needs service",
        rationale: "The organization is present."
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
    aiHumanReviewRequired: false,
    enforcedHumanReviewRequired: false,
    suggestedNextStep: {
      kind: "internal_note",
      text: "Route to service operations for review.",
      requiresStaffApproval: true
    },
    failureReason: null,
    validationIssues: [],
    reviewReasonKeys: [],
    candidateSource: "test_fixture",
    actorType: "system",
    actorId: "ai-contract-test",
    actorLabel: "AI contract test"
  };

  return { ...base, ...overrides };
}

function buildAiQualificationValidatedEvent(
  aiQualificationResultId: string
): CreateInquiryEventRepositoryInput {
  const occurredAt = new Date("2026-06-22T00:00:00.000Z");

  return {
    inquiryId: "inquiry-1",
    eventType: "ai_qualification_validated",
    source: "manual_entry",
    actorType: "system",
    actorId: "ai-contract-test",
    businessConfigVersionId: "generic-operations-demo-1.0.0",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    metadata: {
      inquiryId: "inquiry-1",
      source: "test_fixture",
      actorType: "system",
      actorId: "ai-contract-test",
      actorLabel: "AI contract test",
      businessConfigVersionId: "generic-operations-demo-1.0.0",
      businessConfigKey: "generic-operations-demo",
      businessConfigVersion: "1.0.0",
      contractVersion: AI_QUALIFICATION_CONTRACT_VERSION,
      occurredAt: occurredAt.toISOString(),
      createdAt: occurredAt.toISOString(),
      aiQualificationResultId,
      primaryCategoryKey: "service_job_request",
      secondaryTagKeys: ["project_inquiry"],
      confidence: 0.91,
      missingFieldKeys: [],
      isComplete: true,
      followUpReady: true,
      commitmentReady: true,
      riskFlagKeys: [],
      suggestedRouteTargetKey: "service_operations",
      aiHumanReviewRequired: false,
      enforcedHumanReviewRequired: false,
      rationaleSummary: "The message clearly asks for a service visit."
    },
    occurredAt
  };
}

class FailingInquiryEventRepository implements InquiryEventRepository {
  async createMany(
    _inputs: CreateInquiryEventRepositoryInput[]
  ): Promise<InquiryEventRecord[]> {
    throw new Error("event write failed");
  }

  async list(_filter?: ListInquiryEventsFilter): Promise<InquiryEventRecord[]> {
    return [];
  }
}
