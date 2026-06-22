import Link from "next/link";
import { listInquiries } from "@/server/inquiries";
import { getQualificationForInquiry } from "@/server/qualification";

export const dynamic = "force-dynamic";

export default async function InquiriesPage() {
  const inquiries = await listInquiries();
  const qualificationEntries = await Promise.all(
    inquiries.map(async (inquiry) => [
      inquiry.id,
      await getQualificationForInquiry(inquiry.id)
    ] as const)
  );
  const qualificationByInquiryId = new Map(qualificationEntries);

  return (
    <main className="min-h-screen px-6 py-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 border-b border-slate-200 pb-5">
          <p className="text-sm font-semibold text-blue-700">Inquiry Log</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal text-slate-950">
            Inquiry Log
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Read-only proof that demo and Messenger-shaped inquiries were captured.
          </p>
        </header>

        <div className="mb-5">
          <Link
            className="inline-flex rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
            href="/intake"
          >
            Capture inquiry
          </Link>
        </div>

        {inquiries.length === 0 ? (
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-950">No inquiries yet.</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Use Manual/Demo Intake to create the first inquiry record.
            </p>
          </section>
        ) : (
          <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <tr>
                  <th className="px-4 py-3">Sender</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Qualification</th>
                  <th className="px-4 py-3">Processing</th>
                  <th className="px-4 py-3">Duplicate check</th>
                  <th className="px-4 py-3">Received</th>
                  <th className="px-4 py-3">Configuration</th>
                  <th className="px-4 py-3">Attachments noted</th>
                  <th className="px-4 py-3">Original message</th>
                </tr>
              </thead>
              <tbody>
                {inquiries.map((inquiry) => {
                  const qualification = qualificationByInquiryId.get(inquiry.id) ?? null;

                  return (
                  <tr className="border-b border-slate-100 last:border-b-0" key={inquiry.id}>
                    <td className="px-4 py-3 text-slate-900">
                      {inquiry.senderName ?? inquiry.senderIdentifier ?? "Unknown sender"}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{labelize(inquiry.channel)}</td>
                    <td className="px-4 py-3 text-slate-700">{labelize(inquiry.source)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{inquiry.status}</td>
                    <td className="px-4 py-3 text-slate-700">
                      <div className="grid gap-1">
                        <span>{qualificationSummary(qualification)}</span>
                        <Link
                          className="text-xs font-semibold text-blue-700"
                          href={`/inquiries/${inquiry.id}/qualification`}
                        >
                          Qualify inquiry
                        </Link>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{inquiry.processingStatus}</td>
                    <td className="px-4 py-3 text-slate-700">{duplicateSummary(inquiry)}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {inquiry.receivedAt.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {inquiry.businessConfigKey}@{inquiry.businessConfigVersion}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {attachmentSummary(inquiry.attachmentReferences)}
                    </td>
                    <td className="max-w-md px-4 py-3 text-slate-700">
                      {messagePreview(inquiry.originalMessage)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </main>
  );
}

function qualificationSummary(
  qualification: Awaited<ReturnType<typeof getQualificationForInquiry>>
) {
  if (!qualification) {
    return "Not qualified";
  }

  const missingCount = qualification.qualification.missingFieldKeys.length;

  if (qualification.routeResult.decision === "held") {
    return `Held: ${qualification.routeResult.holdReasonKey ?? "no hold reason"}; ${qualification.routeResult.assignmentMode}; ${missingCount} missing`;
  }

  return `Routed: ${qualification.routeResult.routeTargetKey ?? "no route target"}; ${qualification.routeResult.assignmentMode}; ${missingCount} missing`;
}

function labelize(value: string) {
  return value.replaceAll("_", " ");
}

function messagePreview(message: string) {
  const previewLength = 140;

  if (message.length <= previewLength) {
    return message;
  }

  return `${message.slice(0, previewLength - 3)}...`;
}

function attachmentSummary(
  references: Array<{ type: string; label?: string; notes?: string; contentProcessed: false }>
) {
  if (references.length === 0) {
    return "No attachments noted";
  }

  const [firstReference] = references;
  const referenceLabel = firstReference.label ?? firstReference.notes ?? "Reference only";
  const countLabel = `${references.length} noted`;

  return (
    <div className="grid gap-1">
      <span>
        {countLabel}: {labelize(firstReference.type)} - {referenceLabel}
      </span>
      <span className="text-xs font-semibold text-slate-500">Reference only</span>
    </div>
  );
}

function duplicateSummary(inquiry: {
  duplicateCheckStatus: string;
  duplicateMatchedInquiryId?: string | null;
}) {
  if (inquiry.duplicateCheckStatus === "DuplicateCandidate") {
    return (
      <div className="grid gap-1">
        <span className="font-semibold text-amber-800">Duplicate suspected</span>
        {inquiry.duplicateMatchedInquiryId ? (
          <span className="font-mono text-xs text-slate-500">
            Matched {inquiry.duplicateMatchedInquiryId}
          </span>
        ) : null}
      </div>
    );
  }

  return "Unique";
}
