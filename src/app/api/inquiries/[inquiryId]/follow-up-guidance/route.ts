import { NextResponse } from "next/server";
import {
  SafeFollowUpGuidanceConflictError,
  SafeFollowUpGuidanceNotFoundError,
  generateSafeFollowUpGuidanceForInquiry
} from "@/server/ai-enrichment";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;

  try {
    const payload = await readPayload(request);
    const result = await generateSafeFollowUpGuidanceForInquiry(inquiryId, {
      actorType: "system",
      actorId: payload.actorId ?? "follow-up-guidance-proof-api",
      actorLabel: payload.actorLabel ?? "Follow-up guidance proof API"
    });
    const status = result.followUpGuidance.validationStatus === "accepted" ? 201 : 422;

    return NextResponse.json({ followUpGuidance: result.followUpGuidance }, { status });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    if (error instanceof FollowUpGuidanceBadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof SafeFollowUpGuidanceNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof SafeFollowUpGuidanceConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    return NextResponse.json(
      { error: "Unexpected follow-up guidance failure." },
      { status: 500 }
    );
  }
}

class FollowUpGuidanceBadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FollowUpGuidanceBadRequestError";
  }
}

async function readPayload(request: Request) {
  const text = await request.text();

  if (text.trim().length === 0) {
    return {};
  }

  return requireRecordPayload(JSON.parse(text));
}

function requireRecordPayload(body: unknown): {
  actorId?: string;
  actorLabel?: string;
} {
  if (!isRecord(body)) {
    throw new FollowUpGuidanceBadRequestError("Follow-up guidance payload must be an object.");
  }

  const allowedKeys = new Set(["actorId", "actorLabel"]);
  const unknownKey = Object.keys(body).find((key) => !allowedKeys.has(key));

  if (unknownKey) {
    throw new FollowUpGuidanceBadRequestError(
      `Unsupported follow-up guidance payload key: ${unknownKey}.`
    );
  }

  return {
    actorId: optionalNonEmptyString(body.actorId, "actorId"),
    actorLabel: optionalNonEmptyString(body.actorLabel, "actorLabel")
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalNonEmptyString(value: unknown, fieldName: string) {
  if (typeof value === "undefined") {
    return undefined;
  }

  if (typeof value !== "string" || value.trim().length === 0) {
    throw new FollowUpGuidanceBadRequestError(
      `Follow-up guidance payload field '${fieldName}' must be a non-empty string.`
    );
  }

  return value.trim();
}
