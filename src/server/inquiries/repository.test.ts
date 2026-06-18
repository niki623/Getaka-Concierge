import type { Inquiry, PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { DUPLICATE_CANDIDATE_WINDOW_MS } from "./duplicate-detection";
import { INQUIRY_LIST_LIMIT, PrismaInquiryRepository } from "./repository";

describe("PrismaInquiryRepository", () => {
  it("pages duplicate candidate lookup until sender filtering finds a match", async () => {
    const receivedAt = new Date("2026-06-17T09:00:00.000Z");
    const rows = [
      ...Array.from({ length: INQUIRY_LIST_LIMIT }, (_, index) =>
        buildInquiryRow(`other-${index}`, {
          receivedAt: new Date(receivedAt.getTime() - index),
          senderIdentifier: `other-sender-${index}`
        })
      ),
      buildInquiryRow("target", {
        receivedAt: new Date("2026-06-17T08:30:00.000Z"),
        senderIdentifier: "target-sender"
      })
    ];
    const inquiryDelegate = new FakeInquiryDelegate(rows);
    const repository = new PrismaInquiryRepository({
      inquiry: inquiryDelegate
    } as unknown as PrismaClient);

    const candidate = await repository.findDuplicateCandidate({
      channel: "demo",
      normalizedMessage: "Need help next week",
      receivedAt,
      senderIdentifier: "target-sender",
      senderName: null,
      windowMs: DUPLICATE_CANDIDATE_WINDOW_MS
    });

    expect(candidate?.id).toBe("target");
    expect(inquiryDelegate.calls.map((call) => call.skip ?? 0)).toEqual([
      0,
      INQUIRY_LIST_LIMIT
    ]);
  });
});

class FakeInquiryDelegate {
  calls: Array<{ skip?: number; take?: number }> = [];

  constructor(private readonly rows: Array<Inquiry & { attachmentReferences: [] }>) {}

  async findMany(args: { skip?: number; take?: number }) {
    this.calls.push(args);
    const skip = args.skip ?? 0;
    const take = args.take ?? this.rows.length;

    return this.rows.slice(skip, skip + take);
  }
}

function buildInquiryRow(
  id: string,
  overrides: Partial<Inquiry> = {}
): Inquiry & { attachmentReferences: [] } {
  const now = new Date("2026-06-17T08:00:00.000Z");

  return {
    id,
    businessConfigVersionId: "config-version-1",
    businessConfigKey: "generic-operations-demo",
    businessConfigVersion: "1.0.0",
    source: "manual_entry",
    channel: "demo",
    channelMessageId: null,
    senderIdentifier: "sender-1",
    senderName: null,
    originalMessage: "Need help next week",
    normalizedMessage: "Need help next week",
    receivedAt: now,
    status: "New",
    processingStatus: "Pending",
    duplicateCheckStatus: "Unique",
    duplicateMatchType: null,
    duplicateMatchedInquiryId: null,
    duplicateReason: null,
    duplicateCheckedAt: now,
    duplicateWindowMs: null,
    createdAt: now,
    updatedAt: now,
    attachmentReferences: [],
    ...overrides
  };
}
