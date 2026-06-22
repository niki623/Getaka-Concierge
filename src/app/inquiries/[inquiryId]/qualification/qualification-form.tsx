"use client";

import { FormEvent, useState } from "react";

const FIELD_VALUE_MAX_LENGTH = 500;

type ConfigOption = {
  key: string;
  label: string;
};

type FieldDefinition = ConfigOption & {
  type: string;
};

type QualificationFormProps = {
  inquiryId: string;
  categories: ConfigOption[];
  fields: FieldDefinition[];
  routeTargets: ConfigOption[];
  holdReasons: ConfigOption[];
  currentQualification: CurrentQualificationValue | null;
};

type CurrentQualificationValue = {
  primaryCategoryKey: string;
  secondaryTagKeys: string[];
  fields: Array<{
    fieldKey: string;
    value: string | null;
    valueMode: string;
    isMissing: boolean;
    note: string | null;
  }>;
  routeTargetKey: string | null;
  holdReasonKey: string | null;
  ownerId: string | null;
  workflowKey: string | null;
  assignmentMode: string;
  suggestedNextAction: string | null;
  status: string;
  updatedAt: string;
};

type SaveState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved"; message: string }
  | { status: "error"; message: string };

export function QualificationForm({
  inquiryId,
  categories,
  fields,
  routeTargets,
  holdReasons,
  currentQualification
}: QualificationFormProps) {
  const initialPrimaryCategoryKey =
    currentQualification?.primaryCategoryKey ?? categories[0]?.key ?? "";
  const [saveState, setSaveState] = useState<SaveState>({ status: "idle" });
  const [updatedAt, setUpdatedAt] = useState(currentQualification?.updatedAt ?? null);
  const [primaryCategoryKey, setPrimaryCategoryKey] = useState(initialPrimaryCategoryKey);
  const [secondaryTagKeys, setSecondaryTagKeys] = useState(
    () => new Set(currentQualification?.secondaryTagKeys ?? [])
  );
  const currentFieldByKey = new Map(
    currentQualification?.fields.map((field) => [field.fieldKey, field]) ?? []
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveState({ status: "saving" });

    const form = new FormData(event.currentTarget);
    const submittedFields = fields
      .map((field) => {
        const value = optionalString(form.get(`field:${field.key}`));
        const valueMode = optionalString(form.get(`mode:${field.key}`));
        const isMissing = form.get(`missing:${field.key}`) === "on";
        const note = optionalString(form.get(`note:${field.key}`));

        if (!value && !isMissing && valueMode !== "not_applicable" && !note) {
          return null;
        }

        return {
          fieldKey: field.key,
          value,
          valueMode: valueMode === "not_applicable" ? valueMode : undefined,
          isMissing,
          note
        };
      })
      .filter((field): field is NonNullable<typeof field> => Boolean(field));
    const payload = {
      primaryCategoryKey,
      secondaryTagKeys: Array.from(secondaryTagKeys).filter((key) => key !== primaryCategoryKey),
      fields: submittedFields,
      missingFieldKeys: form.getAll("missingFieldKeys").map(String).filter(Boolean),
      routeTargetKey: optionalString(form.get("routeTargetKey")),
      holdReasonKey: optionalString(form.get("holdReasonKey")),
      ownerId: optionalString(form.get("ownerId")),
      workflowKey: optionalString(form.get("workflowKey")),
      assignmentMode: form.get("assignmentMode")?.toString(),
      status: optionalString(form.get("status")),
      suggestedNextAction: optionalString(form.get("suggestedNextAction")),
      note: optionalString(form.get("note")),
      expectedQualificationUpdatedAt: updatedAt ?? undefined
    };

    try {
      const response = await fetch(`/api/inquiries/${inquiryId}/qualification`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const body = await response.json();

      if (!response.ok) {
        setSaveState({
          status: "error",
          message: typeof body.error === "string" ? body.error : "Qualification was not saved."
        });
        return;
      }

      setUpdatedAt(body.qualification?.updatedAt ?? null);
      setSaveState({
        status: "saved",
        message: `Saved ${body.routeResult?.decision ?? "qualification"} decision with ${body.routeResult?.assignmentMode ?? "manual"} assignment.`
      });
    } catch {
      setSaveState({
        status: "error",
        message: "Qualification was not saved. Check the connection and try again."
      });
    }
  }

  return (
    <form className="border border-slate-200 bg-white p-5" onSubmit={handleSubmit}>
      <input name="expectedQualificationUpdatedAt" type="hidden" value={updatedAt ?? ""} />
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Primary category
          <select
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            name="primaryCategoryKey"
            onChange={(event) => {
              const nextPrimary = event.target.value;
              setPrimaryCategoryKey(nextPrimary);
              setSecondaryTagKeys((current) => {
                const next = new Set(current);
                next.delete(nextPrimary);
                return next;
              });
            }}
            value={primaryCategoryKey}
          >
            {categories.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Assignment mode
          <select
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.assignmentMode ?? "rule_based"}
            name="assignmentMode"
          >
            <option value="rule_based">Rule based</option>
            <option value="manual">Manual</option>
            <option value="staff_confirmed">Staff confirmed</option>
          </select>
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Route target
          <select
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.routeTargetKey ?? ""}
            name="routeTargetKey"
          >
            <option value="">Use rule result</option>
            {routeTargets.map((target) => (
              <option key={target.key} value={target.key}>
                {target.label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Hold reason
          <select
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.holdReasonKey ?? ""}
            name="holdReasonKey"
          >
            <option value="">No manual hold</option>
            {holdReasons.map((reason) => (
              <option key={reason.key} value={reason.key}>
                {reason.label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Owner id
          <input
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.ownerId ?? ""}
            maxLength={128}
            name="ownerId"
            type="text"
          />
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Workflow key
          <input
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.workflowKey ?? ""}
            maxLength={128}
            name="workflowKey"
            type="text"
          />
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Status
          <select
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.status ?? ""}
            name="status"
          >
            <option value="">Use derived status</option>
            <option value="Needs Info">Needs Info</option>
            <option value="Ready for Review">Ready for Review</option>
            <option value="Assigned">Assigned</option>
            <option value="In Progress">In Progress</option>
            <option value="Escalated">Escalated</option>
          </select>
        </label>

        <label className="grid gap-2 text-sm font-semibold text-slate-950">
          Suggested next action
          <input
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
            defaultValue={currentQualification?.suggestedNextAction ?? ""}
            maxLength={500}
            name="suggestedNextAction"
            type="text"
          />
        </label>
      </div>

      <fieldset className="mt-5 border-t border-slate-200 pt-4">
        <legend className="text-sm font-semibold text-slate-950">Secondary tags</legend>
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {categories.map((category) => (
            <label
              className="flex items-center gap-2 text-sm font-medium text-slate-700"
              key={category.key}
            >
              <input
                checked={secondaryTagKeys.has(category.key) && category.key !== primaryCategoryKey}
                disabled={category.key === primaryCategoryKey}
                name="secondaryTagKeys"
                onChange={(event) => {
                  setSecondaryTagKeys((current) => {
                    const next = new Set(current);

                    if (event.target.checked) {
                      next.add(category.key);
                    } else {
                      next.delete(category.key);
                    }

                    return next;
                  });
                }}
                type="checkbox"
                value={category.key}
              />
              {category.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-5 border-t border-slate-200 pt-4">
        <legend className="text-sm font-semibold text-slate-950">Structured fields</legend>
        <div className="mt-3 grid gap-3">
          {fields.map((field) => {
            const currentField = currentFieldByKey.get(field.key);

            return (
              <div
                className="grid gap-2 border-b border-slate-100 pb-3 md:grid-cols-[minmax(0,1fr)_minmax(10rem,12rem)_auto]"
                key={field.key}
              >
                <label className="grid gap-1 text-sm font-semibold text-slate-900">
                  {field.label}
                  <input
                    className="rounded-md border border-slate-300 px-3 py-2 font-normal"
                    defaultValue={currentField?.value ?? ""}
                    maxLength={FIELD_VALUE_MAX_LENGTH}
                    name={`field:${field.key}`}
                    type="text"
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold text-slate-900">
                  Mode
                  <select
                    className="rounded-md border border-slate-300 px-3 py-2 font-normal"
                    defaultValue={
                      currentField?.valueMode === "not_applicable" ? "not_applicable" : ""
                    }
                    name={`mode:${field.key}`}
                  >
                    <option value="">Value or missing</option>
                    <option value="not_applicable">Not applicable</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end text-sm font-medium text-slate-700">
                  <input defaultChecked={currentField?.isMissing ?? false} name={`missing:${field.key}`} type="checkbox" />
                  Missing
                </label>
                <label className="grid gap-1 text-sm font-semibold text-slate-900 md:col-span-3">
                  Field note
                  <input
                    className="rounded-md border border-slate-300 px-3 py-2 font-normal"
                    defaultValue={currentField?.note ?? ""}
                    maxLength={500}
                    name={`note:${field.key}`}
                    type="text"
                  />
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      <label className="mt-5 grid gap-2 text-sm font-semibold text-slate-950">
        Internal note
        <textarea className="min-h-24 rounded-md border border-slate-300 px-3 py-2 font-normal" maxLength={500} name="note" />
      </label>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white" disabled={saveState.status === "saving"} type="submit">
          Save qualification
        </button>
        <p aria-live="polite" className="text-sm font-medium text-slate-700" role="status">
          {saveState.status === "idle"
            ? "Ready to save"
            : saveState.status === "saving"
              ? "Saving qualification"
              : saveState.message}
        </p>
      </div>
    </form>
  );
}

function optionalString(value: FormDataEntryValue | null) {
  const text = value?.toString().trim();
  return text ? text : undefined;
}
