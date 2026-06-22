import { NextResponse } from "next/server";
import {
  AiQualificationConflictError,
  AiQualificationNotFoundError,
  getAiQualificationForInquiry,
  validateAndSaveAiQualificationOutput
} from "@/server/ai-enrichment";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;
  const aiQualification = await getAiQualificationForInquiry(inquiryId);

  if (!aiQualification) {
    return NextResponse.json({ error: "AI qualification not found." }, { status: 404 });
  }

  return NextResponse.json({ aiQualification });
}

export async function POST(request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;

  try {
    const body = await request.json();
    const payload = requireRecordPayload(body);
    const candidateOutput = resolveCandidateOutput(payload);
    const result = await validateAndSaveAiQualificationOutput({
      inquiryId,
      candidateOutput,
      candidateSource: "demo_api",
      actorType: "system",
      actorId: "ai-proof-api",
      actorLabel: "AI proof API"
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    if (error instanceof AiQualificationBadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof AiQualificationNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof AiQualificationConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    throw error;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

class AiQualificationBadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiQualificationBadRequestError";
  }
}

function requireRecordPayload(body: unknown) {
  if (!isRecord(body)) {
    throw new AiQualificationBadRequestError("AI qualification payload must be an object.");
  }

  return body;
}

function resolveCandidateOutput(payload: Record<string, unknown>) {
  if (!Object.hasOwn(payload, "candidateOutput")) {
    return payload;
  }

  if (!isRecord(payload.candidateOutput)) {
    throw new AiQualificationBadRequestError("candidateOutput must be an object.");
  }

  return payload.candidateOutput;
}
