import { NextResponse } from "next/server";
import {
  RoutingPolicyConflictError,
  RoutingPolicyInputRequiredError,
  RoutingPolicyNotFoundError,
  applyDeterministicRoutingPolicyForInquiry,
  type RoutingPolicyResult
} from "@/server/routing";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;

  try {
    const payload = await readPayload(request);
    const result = await applyDeterministicRoutingPolicyForInquiry(inquiryId, {
      actorType: "system",
      actorId: payload.actorId ?? "routing-policy-proof-api",
      actorLabel: payload.actorLabel ?? "Routing policy proof API"
    });

    return NextResponse.json(
      { routingPolicy: toRoutingPolicyRouteResponse(result) },
      { status: statusForResult(result) }
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    if (error instanceof RoutingPolicyBadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof RoutingPolicyNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof RoutingPolicyInputRequiredError) {
      return NextResponse.json(
        { routingPolicy: toRoutingPolicyRouteResponse(error.result) },
        { status: statusForInputRequiredResult(error.result) }
      );
    }

    if (error instanceof RoutingPolicyConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    return NextResponse.json(
      { error: "Unexpected routing policy failure." },
      { status: 500 }
    );
  }
}

class RoutingPolicyBadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoutingPolicyBadRequestError";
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
    throw new RoutingPolicyBadRequestError("Routing policy payload must be an object.");
  }

  const allowedKeys = new Set(["actorId", "actorLabel"]);
  const unknownKey = Object.keys(body).find((key) => !allowedKeys.has(key));

  if (unknownKey) {
    throw new RoutingPolicyBadRequestError(
      `Unsupported routing policy payload key: ${unknownKey}.`
    );
  }

  return {
    actorId: optionalNonEmptyString(body.actorId, "actorId"),
    actorLabel: optionalNonEmptyString(body.actorLabel, "actorLabel")
  };
}

function toRoutingPolicyRouteResponse(result: RoutingPolicyResult) {
  return {
    routeResultId: result.routeResult?.id ?? null,
    qualificationId: result.qualification?.id ?? null,
    sourceAiResultId: result.sourceAiResultId,
    decision: result.decision,
    outcome: result.outcome,
    routeTargetKey: result.routeTargetKey,
    holdReasonKey: result.holdReasonKey,
    assignmentMode: result.assignmentMode,
    policyConfidence: result.policyConfidence,
    aiConfidence: result.aiConfidence,
    autoRouteMinConfidence: result.autoRouteMinConfidence,
    requiredFieldOutcome: result.requiredFieldOutcome,
    blockingRiskOutcome: result.blockingRiskOutcome,
    reason: result.reason,
    primaryReasonKey: result.primaryReasonKey,
    secondaryReasonKeys: result.secondaryReasonKeys,
    blockingReasons: result.blockingReasons,
    missingFieldKeys: result.missingFieldKeys,
    riskFlagKeys: result.riskFlagKeys,
    reviewReasonKeys: result.reviewReasonKeys,
    aiSuggestedRouteTargetKey: result.aiSuggestedRouteTargetKey,
    businessConfigVersionId: result.businessConfigVersionId,
    businessConfigKey: result.businessConfigKey,
    businessConfigVersion: result.businessConfigVersion,
    previousStatus: result.previousStatus,
    currentStatus: result.currentStatus,
    canonicalStateChanged: result.canonicalStateChanged
  };
}

function statusForResult(result: RoutingPolicyResult) {
  if (result.outcome === "manual_route_protected") {
    return 409;
  }

  if (result.outcome === "already_decided") {
    return 200;
  }

  if (result.canonicalStateChanged) {
    return 201;
  }

  return 200;
}

function statusForInputRequiredResult(result: RoutingPolicyResult) {
  if (
    result.primaryReasonKey === "closed_inquiry" ||
    result.primaryReasonKey === "escalated_inquiry_locked"
  ) {
    return 409;
  }

  return 422;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalNonEmptyString(value: unknown, fieldName: string) {
  if (typeof value === "undefined") {
    return undefined;
  }

  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RoutingPolicyBadRequestError(
      `Routing policy payload field '${fieldName}' must be a non-empty string.`
    );
  }

  return value.trim();
}
