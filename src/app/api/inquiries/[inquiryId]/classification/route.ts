import { NextResponse } from "next/server";
import {
  InquiryClassificationConflictError,
  InquiryClassificationNotFoundError,
  classifyInquiryUsingConfig,
  type ClassifyInquiryResult
} from "@/server/ai-enrichment";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;

  try {
    const body = await request.json();
    const payload = requireRecordPayload(body);
    const result = await classifyInquiryUsingConfig(inquiryId, {
      actorType: "system",
      actorId: stringOrNull(payload.actorId) ?? "classification-proof-api",
      actorLabel: stringOrNull(payload.actorLabel) ?? "Classification proof API"
    });

    return NextResponse.json(toClassificationRouteResponse(result));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    if (error instanceof ClassificationBadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof InquiryClassificationNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof InquiryClassificationConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    throw error;
  }
}

class ClassificationBadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClassificationBadRequestError";
  }
}

function requireRecordPayload(body: unknown) {
  if (!isRecord(body)) {
    throw new ClassificationBadRequestError("Classification payload must be an object.");
  }

  return body;
}

function toClassificationRouteResponse(result: ClassifyInquiryResult) {
  const aiQualification = result.aiQualification;

  return {
    classification: {
      resultId: aiQualification.id,
      validationStatus: aiQualification.validationStatus,
      enforcedHumanReviewRequired: aiQualification.enforcedHumanReviewRequired,
      primaryCategoryKey: aiQualification.primaryCategoryKey,
      secondaryTagKeys: aiQualification.secondaryTagKeys,
      confidence: aiQualification.confidence,
      confidenceRationale: aiQualification.confidenceRationale,
      suggestedRouteTargetKey: aiQualification.suggestedRoute?.routeTargetKey ?? null,
      businessConfigVersionId: aiQualification.businessConfigVersionId,
      businessConfigKey: aiQualification.businessConfigKey,
      businessConfigVersion: aiQualification.businessConfigVersion,
      currentInquiryStatus: result.inquiry.status,
      failureReason: aiQualification.failureReason,
      validationIssues: aiQualification.validationIssues
    },
    inquiry: result.inquiry,
    aiQualification,
    validation: result.validation
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}
