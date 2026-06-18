import { NextResponse } from "next/server";
import {
  InquiryConfigurationConflictError,
  InquiryConfigurationNotFoundError,
  InquiryValidationError,
  createInquiryFromCaptureInput,
  listInquiries
} from "@/server/inquiries";

export async function GET() {
  const inquiries = await listInquiries();

  return NextResponse.json({ inquiries });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await createInquiryFromCaptureInput(body);
    const status = result.duplicate.disposition === "existing_returned" ? 200 : 201;

    return NextResponse.json(result, { status });
  } catch (error) {
    if (error instanceof InquiryValidationError) {
      return NextResponse.json({ error: "Invalid inquiry capture payload." }, { status: 400 });
    }

    if (error instanceof InquiryConfigurationNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof InquiryConfigurationConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    throw error;
  }
}
