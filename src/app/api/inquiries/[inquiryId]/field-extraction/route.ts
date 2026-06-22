import { NextResponse } from "next/server";
import {
  InquiryFieldExtractionConflictError,
  InquiryFieldExtractionNotFoundError,
  extractConfiguredFieldsForInquiry,
  type ExtractConfiguredFieldsForInquiryResult
} from "@/server/ai-enrichment";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;

  try {
    const body = await request.json();
    const payload = requireRecordPayload(body);
    const result = await extractConfiguredFieldsForInquiry(inquiryId, {
      actorType: "system",
      actorId: stringOrNull(payload.actorId) ?? "field-extraction-proof-api",
      actorLabel: stringOrNull(payload.actorLabel) ?? "Field extraction proof API"
    });

    return NextResponse.json({ fieldExtraction: toFieldExtractionRouteResponse(result) });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    if (error instanceof FieldExtractionBadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof InquiryFieldExtractionNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof InquiryFieldExtractionConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    throw error;
  }
}

class FieldExtractionBadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FieldExtractionBadRequestError";
  }
}

function requireRecordPayload(body: unknown) {
  if (!isRecord(body)) {
    throw new FieldExtractionBadRequestError("Field extraction payload must be an object.");
  }

  return body;
}

function toFieldExtractionRouteResponse(result: ExtractConfiguredFieldsForInquiryResult) {
  const aiQualification = result.aiQualification;

  return {
    resultId: aiQualification.id,
    validationStatus: aiQualification.validationStatus,
    enforcedHumanReviewRequired: aiQualification.enforcedHumanReviewRequired,
    primaryCategoryKey: aiQualification.primaryCategoryKey,
    extractedFields: aiQualification.extractedFields,
    missingFieldKeys: aiQualification.missingFieldKeys,
    isComplete: result.readiness.isComplete,
    followUpReady: result.readiness.followUpReady,
    commitmentReady: result.readiness.commitmentReady,
    confidence: aiQualification.confidence,
    confidenceRationale: aiQualification.confidenceRationale,
    riskFlagKeys: aiQualification.riskFlags.map((riskFlag) => riskFlag.riskKey),
    reviewReasonKeys: aiQualification.reviewReasonKeys,
    suggestedRouteTargetKey: aiQualification.suggestedRoute?.routeTargetKey ?? null,
    businessConfigVersionId: aiQualification.businessConfigVersionId,
    businessConfigKey: aiQualification.businessConfigKey,
    businessConfigVersion: aiQualification.businessConfigVersion,
    currentInquiryStatus: result.inquiry.status,
    failureReason: aiQualification.failureReason,
    validationIssues: aiQualification.validationIssues
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}
