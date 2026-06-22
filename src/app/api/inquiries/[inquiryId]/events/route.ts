import { NextResponse } from "next/server";
import {
  InquiryEventHistoryNotFoundError,
  getInquiryEventHistoryForInquiry
} from "@/server/status-audit/history";

type RouteContext = {
  params: Promise<{ inquiryId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { inquiryId } = await context.params;
  const normalizedInquiryId = inquiryId.trim();

  if (normalizedInquiryId.length === 0) {
    return NextResponse.json({ error: "Invalid inquiry id." }, { status: 400 });
  }

  try {
    const events = await getInquiryEventHistoryForInquiry(normalizedInquiryId);

    return NextResponse.json({ events });
  } catch (error) {
    if (error instanceof InquiryEventHistoryNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    throw error;
  }
}
