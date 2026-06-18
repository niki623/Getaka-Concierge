import { getConfigurationReferenceView } from "@/server/configuration";
import type { BusinessConfiguration } from "@/server/configuration";

export const dynamic = "force-dynamic";

export default async function ConfigurationPage() {
  const { defaultConfiguration, configurations } = await getConfigurationReferenceView();

  return (
    <main className="min-h-screen px-6 py-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 border-b border-slate-200 pb-5">
          <p className="text-sm font-semibold text-blue-700">Configuration Reference</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal text-slate-950">
            Active Business Rules
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Read-only view of seeded configuration versions. Guidance shown here constrains
            staff-approved follow-up and must not be treated as autonomous customer commitment.
          </p>
        </header>

        <section className="mb-5 border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-950">Active configuration</h2>
          <p className="mt-1 font-mono text-xs text-slate-600">
            {defaultConfiguration.businessConfigKey}@{defaultConfiguration.businessConfigVersion}
          </p>
          <p className="mt-2 text-sm text-slate-700">
            Explicit default: {defaultConfiguration.displayName}
          </p>
        </section>

        <div className="grid gap-5">
          {configurations.map((config) => (
            <section
              className="rounded-lg border border-slate-200 bg-white p-5"
              key={`${config.businessConfigKey}@${config.businessConfigVersion}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-slate-950">{config.displayName}</h2>
                  <p className="mt-1 font-mono text-xs text-slate-600">
                    {config.businessConfigKey}@{config.businessConfigVersion}
                  </p>
                </div>
                <div className="flex gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
                    {config.isActive ? "Active" : "Inactive"}
                  </span>
                  {config.isDefault ? (
                    <span className="rounded-full bg-blue-100 px-3 py-1 text-blue-800">
                      Default
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 grid gap-5 lg:grid-cols-2">
                <ReferenceList
                  items={config.categories.map((item) => item.label)}
                  title="Categories"
                />
                <ReferenceList
                  items={config.fieldDefinitions.map(
                    (item) =>
                      `${item.label} (${item.type}${item.sensitive ? ", sensitive" : ""})`
                  )}
                  title="Field definitions"
                />
                <ReferenceList
                  items={config.routeTargets.map((item) => item.label)}
                  title="Route targets"
                />
                <ReferenceList
                  items={config.holdReasons.map((item) => item.label)}
                  title="Hold reasons"
                />
                <ReferenceList
                  items={requiredFieldRuleLabels(config)}
                  title="Required fields"
                />
                <ReferenceList
                  items={routingRuleLabels(config)}
                  title="Routing rules"
                />
                <ReferenceList
                  items={escalationRuleLabels(config)}
                  title="Review rules"
                />
              </div>

              <div className="mt-5 rounded-md border border-violet-100 bg-violet-50 p-4">
                <h3 className="text-sm font-semibold text-violet-900">Approved guidance</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-violet-900">
                  {config.approvedResponseGuidance.map((guidance) => (
                    <li key={guidance.key}>
                      <span>{guidance.guidance}</span>
                      <span className="block text-xs font-semibold">
                        Prohibited commitments: {guidance.prohibitedCommitments.join(", ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-950">Confidence policy</h3>
                <dl className="mt-2 grid gap-2 text-sm text-slate-700 sm:grid-cols-3">
                  <div>
                    <dt className="font-semibold">Auto-route min</dt>
                    <dd>{config.confidencePolicy.autoRouteMinConfidence}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Staff review below</dt>
                    <dd>{config.confidencePolicy.staffReviewBelowConfidence}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Escalate below</dt>
                    <dd>{config.confidencePolicy.humanEscalationBelowConfidence}</dd>
                  </div>
                </dl>
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

function ReferenceList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-950">{title}</h3>
      <ul className="mt-2 space-y-1 text-sm leading-6 text-slate-700">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function requiredFieldRuleLabels(config: BusinessConfiguration) {
  return config.requiredFieldRules.map((rule) => {
    const categoryLabel = labelFor(config.categories, rule.categoryKey);
    const fieldLabels = rule.fieldKeys.map((fieldKey) =>
      labelFor(config.fieldDefinitions, fieldKey)
    );

    return `${categoryLabel}: ${fieldLabels.join(", ")}`;
  });
}

function routingRuleLabels(config: BusinessConfiguration) {
  return config.routingRules.map((rule) => {
    const categoryLabel = labelFor(config.categories, rule.categoryKey);
    const routeLabel = labelFor(config.routeTargets, rule.routeTargetKey);
    const fieldMode = rule.requiresAllRequiredFields
      ? "requires all required fields"
      : "may route before all required fields";

    return `${categoryLabel} -> ${routeLabel} (${fieldMode})`;
  });
}

function escalationRuleLabels(config: BusinessConfiguration) {
  return config.escalationRules.map((rule) => {
    const holdLabel = labelFor(config.holdReasons, rule.holdReasonKey);

    return `${rule.label} -> ${holdLabel}; triggers: ${rule.triggers.join(", ")}`;
  });
}

function labelFor(items: Array<{ key: string; label: string }>, key: string) {
  return items.find((item) => item.key === key)?.label ?? key;
}
