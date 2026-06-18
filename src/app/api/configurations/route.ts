import { NextResponse } from "next/server";
import { getConfigurationReferenceView } from "@/server/configuration";

export async function GET() {
  const body = await getConfigurationReferenceView();

  return NextResponse.json(body);
}
