import { z } from "zod";
import type { BusinessConfiguration } from "../configuration/schema";
import { inquiryStatusSchema, type InquiryStatus } from "../inquiries/schema";
import { inquiryEventActorTypeSchema } from "../status-audit/schema";

const ITEM_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
const BOUNDED_TEXT_MAX_LENGTH = 500;
const BOUNDED_ID_MAX_LENGTH = 128;
const FIELD_VALUE_MAX_LENGTH = 500;
const FIELD_NOTE_MAX_LENGTH = 500;
const SUGGESTED_NEXT_ACTION_MAX_LENGTH = 500;

const itemKeySchema = z.string().trim().regex(ITEM_KEY_PATTERN, {
  message: "Keys must be lowercase snake_case."
});

const optionalBoundedTextSchema = z
  .string()
  .trim()
  .max(BOUNDED_TEXT_MAX_LENGTH)
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const optionalBoundedIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(BOUNDED_ID_MAX_LENGTH)
  .optional();

export const qualificationAssignmentModeSchema = z.enum([
  "manual",
  "rule_based",
  "staff_confirmed"
]);

export const routeDecisionSchema = z.enum(["routed", "held"]);

export const qualificationFieldValueModeSchema = z.enum([
  "provided",
  "missing",
  "not_applicable"
]);

export const qualificationFieldInputSchema = z
  .object({
    fieldKey: itemKeySchema,
    value: z.union([z.string().max(FIELD_VALUE_MAX_LENGTH), z.number(), z.boolean()]).optional(),
    valueMode: qualificationFieldValueModeSchema.optional(),
    isMissing: z.boolean().optional(),
    note: z
      .string()
      .trim()
      .max(FIELD_NOTE_MAX_LENGTH)
      .optional()
      .transform((value) => (value === "" ? undefined : value))
  })
  .strict();

export const qualificationInputSchema = z
  .object({
    inquiryId: z.string().trim().min(1),
    primaryCategoryKey: itemKeySchema,
    secondaryTagKeys: z.array(itemKeySchema).max(10).default([]),
    fields: z.array(qualificationFieldInputSchema).max(50).default([]),
    missingFieldKeys: z.array(itemKeySchema).max(50).default([]),
    routeTargetKey: itemKeySchema.optional(),
    ownerId: optionalBoundedIdSchema,
    workflowKey: optionalBoundedIdSchema,
    assignmentMode: qualificationAssignmentModeSchema.default("rule_based"),
    holdReasonKey: itemKeySchema.optional(),
    suggestedNextAction: z
      .string()
      .trim()
      .max(SUGGESTED_NEXT_ACTION_MAX_LENGTH)
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
    status: inquiryStatusSchema.optional(),
    actorType: inquiryEventActorTypeSchema,
    actorId: optionalBoundedIdSchema,
    actorLabel: optionalBoundedTextSchema,
    note: optionalBoundedTextSchema,
    expectedQualificationUpdatedAt: z.string().datetime({ offset: true }).optional()
  })
  .strict()
  .superRefine((input, context) => {
    requireUniqueValues(input.secondaryTagKeys, "secondaryTagKeys", context);
    requireUniqueValues(input.fields.map((field) => field.fieldKey), "fields", context);
    requireUniqueValues(input.missingFieldKeys, "missingFieldKeys", context);

    for (const field of input.fields) {
      if (field.valueMode === "not_applicable" && !field.note) {
        context.addIssue({
          code: "custom",
          path: ["fields", input.fields.indexOf(field), "note"],
          message: "Not-applicable fields require a bounded internal note."
        });
      }
    }
  });

export const qualificationFieldRecordSchema = z.object({
  id: z.string().min(1),
  qualificationId: z.string().min(1),
  inquiryId: z.string().min(1),
  fieldKey: itemKeySchema,
  value: z.string().nullable(),
  valueMode: qualificationFieldValueModeSchema,
  isRequired: z.boolean(),
  isMissing: z.boolean(),
  note: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date()
});

export const qualificationRecordSchema = z.object({
  id: z.string().min(1),
  inquiryId: z.string().min(1),
  businessConfigVersionId: z.string().min(1),
  businessConfigKey: z.string().min(1),
  businessConfigVersion: z.string().min(1),
  primaryCategoryKey: itemKeySchema,
  secondaryTagKeys: z.array(itemKeySchema),
  fields: z.array(qualificationFieldRecordSchema),
  missingFieldKeys: z.array(itemKeySchema),
  holdReasonKey: itemKeySchema.nullable(),
  currentRouteResultId: z.string().min(1).nullable(),
  suggestedNextAction: z.string().nullable(),
  actorType: inquiryEventActorTypeSchema,
  actorId: z.string().nullable(),
  actorLabel: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date()
});

export const routeResultRecordSchema = z.object({
  id: z.string().min(1),
  inquiryId: z.string().min(1),
  qualificationId: z.string().min(1).nullable(),
  businessConfigVersionId: z.string().min(1),
  businessConfigKey: z.string().min(1),
  businessConfigVersion: z.string().min(1),
  decision: routeDecisionSchema,
  routeTargetKey: itemKeySchema.nullable(),
  ownerId: z.string().nullable(),
  workflowKey: z.string().nullable(),
  assignmentMode: qualificationAssignmentModeSchema,
  holdReasonKey: itemKeySchema.nullable(),
  reason: z.string().min(1),
  actorType: inquiryEventActorTypeSchema,
  actorId: z.string().nullable(),
  actorLabel: z.string().nullable(),
  createdAt: z.date()
});

export type QualificationAssignmentMode = z.infer<typeof qualificationAssignmentModeSchema>;
export type RouteDecision = z.infer<typeof routeDecisionSchema>;
export type QualificationFieldValueMode = z.infer<typeof qualificationFieldValueModeSchema>;
export type QualificationFieldInput = z.infer<typeof qualificationFieldInputSchema>;
export type SaveManualQualificationPayload = z.input<typeof qualificationInputSchema>;
export type SaveManualQualificationInput = z.infer<typeof qualificationInputSchema>;
export type QualificationFieldRecord = z.infer<typeof qualificationFieldRecordSchema>;
export type QualificationRecord = z.infer<typeof qualificationRecordSchema>;
export type RouteResultRecord = z.infer<typeof routeResultRecordSchema>;

export type QualificationDraft = {
  qualification: {
    primaryCategoryKey: string;
    secondaryTagKeys: string[];
    fields: Array<{
      fieldKey: string;
      value: string | null;
      valueMode: QualificationFieldValueMode;
      isRequired: boolean;
      isMissing: boolean;
      note: string | null;
    }>;
    missingFieldKeys: string[];
    holdReasonKey: string | null;
    suggestedNextAction: string | null;
    actorType: SaveManualQualificationInput["actorType"];
    actorId: string | null;
    actorLabel: string | null;
  };
  routeResult: {
    decision: RouteDecision;
    routeTargetKey: string | null;
    ownerId: string | null;
    workflowKey: string | null;
    assignmentMode: QualificationAssignmentMode;
    holdReasonKey: string | null;
    reason: string;
    defaultStatus: InquiryStatus;
    actorType: SaveManualQualificationInput["actorType"];
    actorId: string | null;
    actorLabel: string | null;
  };
};

export function computeQualificationDraft(
  input: SaveManualQualificationInput,
  config: BusinessConfiguration
): QualificationDraft {
  const parsedInput = qualificationInputSchema.parse(input);
  const references = buildConfigReferences(config);

  assertKnownKey(parsedInput.primaryCategoryKey, references.categoryKeys, "primaryCategoryKey");

  if (parsedInput.secondaryTagKeys.includes(parsedInput.primaryCategoryKey)) {
    throw new QualificationSchemaError("Secondary tags must not repeat the primary category.");
  }

  for (const key of parsedInput.secondaryTagKeys) {
    assertKnownKey(key, references.categoryKeys, "secondaryTagKeys");
  }

  for (const field of parsedInput.fields) {
    assertKnownKey(field.fieldKey, references.fieldKeys, "fields");
  }

  for (const key of parsedInput.missingFieldKeys) {
    assertKnownKey(key, references.fieldKeys, "missingFieldKeys");
  }

  if (parsedInput.routeTargetKey) {
    assertKnownKey(parsedInput.routeTargetKey, references.routeTargetKeys, "routeTargetKey");
  }

  if (parsedInput.holdReasonKey) {
    assertKnownKey(parsedInput.holdReasonKey, references.holdReasonKeys, "holdReasonKey");
  }

  if (parsedInput.status === "Closed") {
    throw new QualificationSchemaError("Closed inquiries require a future explicit workflow.");
  }

  const requiredFieldKeys =
    config.requiredFieldRules.find(
      (rule) => rule.categoryKey === parsedInput.primaryCategoryKey
    )?.fieldKeys ?? [];
  const requiredFieldKeySet = new Set(requiredFieldKeys);
  const configuredFieldOrder = config.fieldDefinitions.map((field) => field.key);
  const fieldInputByKey = new Map(
    parsedInput.fields
      .filter(isMeaningfulFieldInput)
      .map((field) => [field.fieldKey, field])
  );
  const draftFieldKeys = configuredFieldOrder.filter(
    (key) =>
      fieldInputByKey.has(key) ||
      requiredFieldKeySet.has(key) ||
      parsedInput.missingFieldKeys.includes(key)
  );
  const explicitMissingKeys = new Set(parsedInput.missingFieldKeys);
  const fields = draftFieldKeys.map((fieldKey) =>
    buildFieldDraft(
      fieldKey,
      fieldInputByKey.get(fieldKey),
      requiredFieldKeySet.has(fieldKey),
      explicitMissingKeys.has(fieldKey),
      references.fieldTypeByKey.get(fieldKey) ?? "text"
    )
  );
  const missingFieldKeys = fields
    .filter((field) => field.isMissing)
    .map((field) => field.fieldKey)
    .sort();
  const deterministicRoute = computeDeterministicRoute(
    parsedInput.primaryCategoryKey,
    missingFieldKeys,
    config
  );
  validateComputedHoldReason(deterministicRoute.holdReasonKey, references.holdReasonKeys);
  const routeResult = applyAssignmentMode(parsedInput, deterministicRoute);
  const defaultStatus = parsedInput.status ?? routeResult.defaultStatus;

  validateStatusForRoute(defaultStatus, routeResult);

  return {
    qualification: {
      primaryCategoryKey: parsedInput.primaryCategoryKey,
      secondaryTagKeys: parsedInput.secondaryTagKeys,
      fields,
      missingFieldKeys,
      holdReasonKey: routeResult.holdReasonKey,
      suggestedNextAction: parsedInput.suggestedNextAction ?? null,
      actorType: parsedInput.actorType,
      actorId: parsedInput.actorId ?? null,
      actorLabel: parsedInput.actorLabel ?? null
    },
    routeResult: {
      decision: routeResult.decision,
      routeTargetKey: routeResult.routeTargetKey,
      ownerId: parsedInput.ownerId ?? null,
      workflowKey: parsedInput.workflowKey ?? null,
      assignmentMode: routeResult.assignmentMode,
      holdReasonKey: routeResult.holdReasonKey,
      reason: routeResult.reason,
      defaultStatus,
      actorType: parsedInput.actorType,
      actorId: parsedInput.actorId ?? null,
      actorLabel: parsedInput.actorLabel ?? null
    }
  };
}

export class QualificationSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationSchemaError";
  }
}

function requireUniqueValues(
  values: string[],
  path: string,
  context: z.RefinementCtx
) {
  const seen = new Set<string>();

  values.forEach((value, index) => {
    if (seen.has(value)) {
      context.addIssue({
        code: "custom",
        path: [path, index],
        message: `Duplicate '${value}' is not allowed.`
      });
    }

    seen.add(value);
  });
}

function buildConfigReferences(config: BusinessConfiguration) {
  return {
    categoryKeys: new Set(config.categories.map((category) => category.key)),
    fieldKeys: new Set(config.fieldDefinitions.map((field) => field.key)),
    fieldTypeByKey: new Map(
      config.fieldDefinitions.map((field) => [field.key, field.type] as const)
    ),
    routeTargetKeys: new Set(config.routeTargets.map((target) => target.key)),
    holdReasonKeys: new Set(config.holdReasons.map((reason) => reason.key))
  };
}

function assertKnownKey(key: string, knownKeys: Set<string>, fieldName: string) {
  if (!knownKeys.has(key)) {
    throw new QualificationSchemaError(`Unknown ${fieldName}: ${key}.`);
  }
}

function buildFieldDraft(
  fieldKey: string,
  input: QualificationFieldInput | undefined,
  isRequired: boolean,
  isExplicitlyMissing: boolean,
  fieldType: BusinessConfiguration["fieldDefinitions"][number]["type"]
) {
  const note = input?.note ?? null;
  const normalizedValue = normalizeFieldValue(input?.value, fieldType);
  const isNotApplicable = input?.valueMode === "not_applicable";
  const hasProvidedValue = normalizedValue !== null;
  const isMissing =
    !isNotApplicable &&
    (input?.isMissing === true || isExplicitlyMissing || (isRequired && !hasProvidedValue));
  const valueMode: QualificationFieldValueMode = isNotApplicable
    ? "not_applicable"
    : isMissing
      ? "missing"
      : "provided";

  return {
    fieldKey,
    value: valueMode === "provided" && hasProvidedValue ? normalizedValue : null,
    valueMode,
    isRequired,
    isMissing,
    note
  };
}

function normalizeFieldValue(
  value: string | number | boolean | undefined,
  fieldType: BusinessConfiguration["fieldDefinitions"][number]["type"]
) {
  if (value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    if (trimmed.length > FIELD_VALUE_MAX_LENGTH) {
      throw new QualificationSchemaError(
        `Field values must be ${FIELD_VALUE_MAX_LENGTH} characters or fewer.`
      );
    }

    if (fieldType === "date" && Number.isNaN(new Date(trimmed).getTime())) {
      throw new QualificationSchemaError("Date field values must be valid dates.");
    }

    if (fieldType === "number" && Number.isNaN(Number(trimmed))) {
      throw new QualificationSchemaError("Number field values must be numeric.");
    }

    if (fieldType === "boolean" && !["true", "false"].includes(trimmed.toLowerCase())) {
      throw new QualificationSchemaError("Boolean field values must be true or false.");
    }

    return trimmed;
  }

  if (fieldType === "boolean" && typeof value === "boolean") {
    return String(value);
  }

  if (fieldType === "number" && typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  throw new QualificationSchemaError(`Invalid value for ${fieldType} field.`);
}

function computeDeterministicRoute(
  primaryCategoryKey: string,
  missingFieldKeys: string[],
  config: BusinessConfiguration
) {
  if (primaryCategoryKey === "human_escalation") {
    return {
      decision: "held" as const,
      routeTargetKey: config.routeTargets.some((target) => target.key === "staff_review")
        ? "staff_review"
        : null,
      holdReasonKey: "urgent_or_sensitive",
      reason: "human_escalation",
      defaultStatus: "Escalated" as const
    };
  }

  if (missingFieldKeys.length > 0) {
    return {
      decision: "held" as const,
      routeTargetKey: null,
      holdReasonKey: "missing_required_fields",
      reason: "missing_required_fields",
      defaultStatus: "Needs Info" as const
    };
  }

  const routingRule = config.routingRules.find(
    (rule) => rule.categoryKey === primaryCategoryKey
  );
  const hasRouteTarget = routingRule
    ? config.routeTargets.some((target) => target.key === routingRule.routeTargetKey)
    : false;

  if (!routingRule || !hasRouteTarget) {
    return {
      decision: "held" as const,
      routeTargetKey: null,
      holdReasonKey: "no_route_match",
      reason: "no_route_match",
      defaultStatus: "Ready for Review" as const
    };
  }

  return {
    decision: "routed" as const,
    routeTargetKey: routingRule.routeTargetKey,
    holdReasonKey: null,
    reason: `routing_rule:${primaryCategoryKey}`,
    defaultStatus: "Assigned" as const
  };
}

function applyAssignmentMode(
  input: SaveManualQualificationInput,
  deterministicRoute: {
    decision: RouteDecision;
    routeTargetKey: string | null;
    holdReasonKey: string | null;
    reason: string;
    defaultStatus: InquiryStatus;
  }
) {
  if (input.assignmentMode === "rule_based") {
    if (input.routeTargetKey !== undefined && input.routeTargetKey !== deterministicRoute.routeTargetKey) {
      throw new QualificationSchemaError(
        "Rule-based route target must match the deterministic result."
      );
    }

    if (input.holdReasonKey !== undefined && input.holdReasonKey !== deterministicRoute.holdReasonKey) {
      throw new QualificationSchemaError(
        "Rule-based hold reason must match the deterministic result."
      );
    }

    return {
      ...deterministicRoute,
      assignmentMode: "rule_based" as const
    };
  }

  const staffHeld = Boolean(input.holdReasonKey);

  if (staffHeld) {
    return {
      decision: "held" as const,
      routeTargetKey: input.routeTargetKey ?? null,
      holdReasonKey: input.holdReasonKey ?? null,
      reason: `staff_hold:${input.holdReasonKey}`,
      defaultStatus: statusForHoldReason(input.holdReasonKey ?? null),
      assignmentMode: input.assignmentMode
    };
  }

  if (input.routeTargetKey) {
    return {
      decision: "routed" as const,
      routeTargetKey: input.routeTargetKey,
      holdReasonKey: null,
      reason:
        input.assignmentMode === "manual"
          ? "manual_route"
          : `staff_confirmed:${deterministicRoute.reason}`,
      defaultStatus: "Assigned" as const,
      assignmentMode: input.assignmentMode
    };
  }

  if (input.assignmentMode === "staff_confirmed") {
    return {
      ...deterministicRoute,
      reason: `staff_confirmed:${deterministicRoute.reason}`,
      assignmentMode: "staff_confirmed" as const
    };
  }

  throw new QualificationSchemaError("Manual assignment requires a route target or hold reason.");
}

function isMeaningfulFieldInput(field: QualificationFieldInput) {
  return (
    hasRawFieldValue(field.value) ||
    field.isMissing === true ||
    field.valueMode === "not_applicable"
  );
}

function hasRawFieldValue(value: QualificationFieldInput["value"]) {
  if (typeof value === "string") {
    return value.trim() !== "";
  }

  return value !== undefined;
}

function validateComputedHoldReason(
  holdReasonKey: string | null,
  holdReasonKeys: Set<string>
) {
  if (holdReasonKey) {
    assertKnownKey(holdReasonKey, holdReasonKeys, "deterministic holdReasonKey");
  }
}

function validateStatusForRoute(
  status: InquiryStatus,
  routeResult: {
    decision: RouteDecision;
    holdReasonKey: string | null;
    defaultStatus: InquiryStatus;
  }
) {
  if (routeResult.decision === "routed") {
    if (!["Assigned", "In Progress"].includes(status)) {
      throw new QualificationSchemaError("Routed inquiries must use an assignment status.");
    }

    return;
  }

  if (status !== routeResult.defaultStatus) {
    throw new QualificationSchemaError("Held inquiries must use the derived hold status.");
  }
}

function statusForHoldReason(holdReasonKey: string | null): InquiryStatus {
  if (
    holdReasonKey &&
    ["urgent_or_sensitive", "technical_or_commercial_review", "commitment_requested"].includes(
      holdReasonKey
    )
  ) {
    return "Escalated";
  }

  if (holdReasonKey === "missing_required_fields") {
    return "Needs Info";
  }

  return "Ready for Review";
}
