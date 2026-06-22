import { NextResponse } from "next/server";
import {
  QualificationConflictError,
  QualificationNotFoundError,
  QualificationValidationError,
  getQualificationForInquiry,
  saveManualQualification,
  type SaveManualQualificationPayload
} from "@/server/qualification";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;
  const snapshot = await getQualificationForInquiry(inquiryId);

  if (!snapshot) {
    return NextResponse.json({ error: "Qualification not found." }, { status: 404 });
  }

  return NextResponse.json(snapshot);
}

export async function PUT(request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;

  try {
    const body = await request.json();
    const payload = isRecord(body) ? body : {};
    const result = await saveManualQualification({
      ...payload,
      inquiryId,
      actorType: "staff",
      actorId: "demo-staff",
      actorLabel: "Demo staff"
    } as SaveManualQualificationPayload);

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof QualificationValidationError) {
      return NextResponse.json({ error: "Invalid qualification payload." }, { status: 400 });
    }

    if (error instanceof QualificationNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof QualificationConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    throw error;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
