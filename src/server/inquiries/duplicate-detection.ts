import { z } from "zod";
import { normalizeMessageText, type InboundMessageChannel } from "./inbound-message";
import type { InquiryRecord } from "./schema";

export const DUPLICATE_CANDIDATE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const DUPLICATE_SUSPECTED_REASON = "duplicate_suspected";

export const duplicateCheckStatusSchema = z.enum(["Unique", "DuplicateCandidate"]);
export const duplicateDispositionSchema = z.enum([
  "created_unique",
  "existing_returned",
  "duplicate_candidate_created"
]);
export const duplicateMatchTypeSchema = z.enum([
  "none",
  "channel_message_id",
  "sender_normalized_message_window"
]);

export type DuplicateCheckStatus = z.infer<typeof duplicateCheckStatusSchema>;
export type DuplicateDisposition = z.infer<typeof duplicateDispositionSchema>;
export type DuplicateMatchType = z.infer<typeof duplicateMatchTypeSchema>;

export type DuplicateCandidateLookupInput = {
  channel: InboundMessageChannel;
  normalizedMessage: string;
  receivedAt: Date;
  windowMs: number;
  senderIdentifier?: string | null;
  senderName?: string | null;
};

export type DuplicateSenderKey =
  | { kind: "senderIdentifier"; value: string }
  | { kind: "senderName"; value: string };

export function getDuplicateSenderKey(input: {
  senderIdentifier?: string | null;
  senderName?: string | null;
}): DuplicateSenderKey | null {
  const senderIdentifier = input.senderIdentifier?.trim();

  if (senderIdentifier) {
    return { kind: "senderIdentifier", value: senderIdentifier };
  }

  const senderName = input.senderName ? normalizeMessageText(input.senderName) : "";

  if (senderName) {
    return { kind: "senderName", value: senderName };
  }

  return null;
}

export function isWithinDuplicateWindow(left: Date, right: Date, windowMs: number) {
  return Math.abs(left.getTime() - right.getTime()) <= windowMs;
}

export function getDuplicateWindowBounds(receivedAt: Date, windowMs: number) {
  return {
    earliest: new Date(receivedAt.getTime() - windowMs),
    latest: new Date(receivedAt.getTime() + windowMs)
  };
}

export function isDuplicateCandidateMatch(
  input: DuplicateCandidateLookupInput,
  candidate: InquiryRecord
) {
  if (candidate.status === "Closed") {
    return false;
  }

  if (candidate.duplicateCheckStatus !== "Unique") {
    return false;
  }

  if (candidate.channel !== input.channel) {
    return false;
  }

  if (candidate.normalizedMessage !== input.normalizedMessage) {
    return false;
  }

  if (!isWithinDuplicateWindow(input.receivedAt, candidate.receivedAt, input.windowMs)) {
    return false;
  }

  return hasMatchingDuplicateSender(input, candidate);
}

function hasMatchingDuplicateSender(
  input: DuplicateCandidateLookupInput,
  candidate: InquiryRecord
) {
  const inputSenderIdentifier = input.senderIdentifier?.trim();
  const candidateSenderIdentifier = candidate.senderIdentifier?.trim();

  if (inputSenderIdentifier && candidateSenderIdentifier) {
    return inputSenderIdentifier === candidateSenderIdentifier;
  }

  const inputSenderName = input.senderName ? normalizeMessageText(input.senderName) : "";
  const candidateSenderName = candidate.senderName
    ? normalizeMessageText(candidate.senderName)
    : "";

  return Boolean(inputSenderName && candidateSenderName && inputSenderName === candidateSenderName);
}
