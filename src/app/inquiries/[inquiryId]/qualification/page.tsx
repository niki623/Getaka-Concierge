import Link from "next/link";
import { notFound } from "next/navigation";
import { getConfigurationRepository } from "@/server/configuration/repository";
import { getInquiryRepository } from "@/server/inquiries/repository";
import { getQualificationForInquiry } from "@/server/qualification";
import { QualificationForm } from "./qualification-form";

export const dynamic = "force-dynamic";

type QualificationPageProps = {
  params: Promise<{ inquiryId: string }>;
};

export default async function InquiryQualificationPage({ params }: QualificationPageProps) {
  const { inquiryId } = await params;
  const inquiryRepository = getInquiryRepository();
  const configRepository = getConfigurationRepository();
  const inquiry = await inquiryRepository.findById(inquiryId);

  if (!inquiry) {
    notFound();
  }

  const [configVersion, currentSnapshot] = await Promise.all([
    configRepository.getVersion(inquiry.businessConfigKey, inquiry.businessConfigVersion),
    getQualificationForInquiry(inquiry.id)
  ]);

  if (!configVersion) {
    notFound();
  }

  const currentQualification = currentSnapshot
    ? {
        primaryCategoryKey: currentSnapshot.qualification.primaryCategoryKey,
        secondaryTagKeys: currentSnapshot.qualification.secondaryTagKeys,
        fields: currentSnapshot.qualification.fields.map((field) => ({
          fieldKey: field.fieldKey,
          value: field.value,
          valueMode: field.valueMode,
          isMissing: field.isMissing,
          note: field.note
        })),
        routeTargetKey: currentSnapshot.routeResult.routeTargetKey,
        holdReasonKey: currentSnapshot.routeResult.holdReasonKey,
        ownerId: currentSnapshot.routeResult.ownerId,
        workflowKey: currentSnapshot.routeResult.workflowKey,
        assignmentMode: currentSnapshot.routeResult.assignmentMode,
        suggestedNextAction: currentSnapshot.qualification.suggestedNextAction,
        status: inquiry.status,
        updatedAt: currentSnapshot.qualification.updatedAt.toISOString()
      }
    : null;

  return (
    <main className="min-h-screen px-6 py-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 border-b border-slate-200 pb-5">
          <Link className="text-sm font-semibold text-blue-700" href="/inquiries">
            Inquiry Log
          </Link>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal text-slate-950">
            Manual Qualification
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            {inquiry.senderName ?? inquiry.senderIdentifier ?? "Unknown sender"} -{" "}
            {inquiry.businessConfigKey}@{inquiry.businessConfigVersion} - Status {inquiry.status}
          </p>
        </header>

        <section className="mb-5 border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <dl className="grid gap-3 md:grid-cols-3">
            <div>
              <dt className="font-semibold text-slate-950">Current category</dt>
              <dd>{currentSnapshot?.qualification.primaryCategoryKey ?? "Not qualified"}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-950">Route decision</dt>
              <dd>{routeSummary(currentSnapshot)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-950">Missing fields</dt>
              <dd>
                {currentSnapshot
                  ? `${currentSnapshot.qualification.missingFieldKeys.length} missing`
                  : "Not computed"}
              </dd>
            </div>
          </dl>
        </section>

        <QualificationForm
          categories={configVersion.config.categories.map(({ key, label }) => ({ key, label }))}
          currentQualification={currentQualification}
          fields={configVersion.config.fieldDefinitions.map(({ key, label, type }) => ({
            key,
            label,
            type
          }))}
          holdReasons={configVersion.config.holdReasons.map(({ key, label }) => ({
            key,
            label
          }))}
          inquiryId={inquiry.id}
          routeTargets={configVersion.config.routeTargets.map(({ key, label }) => ({
            key,
            label
          }))}
        />
      </div>
    </main>
  );
}

function routeSummary(snapshot: Awaited<ReturnType<typeof getQualificationForInquiry>>) {
  if (!snapshot) {
    return "Not routed or held";
  }

  if (snapshot.routeResult.decision === "held") {
    return `Held: ${snapshot.routeResult.holdReasonKey ?? "no hold reason"} - ${snapshot.routeResult.assignmentMode}`;
  }

  return `Routed: ${snapshot.routeResult.routeTargetKey ?? "no route target"} - ${snapshot.routeResult.assignmentMode}`;
}
