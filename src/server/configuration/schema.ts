import { z } from "zod";

const configKeySchema = z.string().regex(/^[a-z][a-z0-9-]*$/, {
  message: "Configuration keys must be lowercase kebab-case."
});

const itemKeySchema = z.string().regex(/^[a-z][a-z0-9_]*$/, {
  message: "Configuration item keys must be lowercase snake_case."
});

const semanticVersionSchema = z.string().regex(/^\d+\.\d+\.\d+$/, {
  message: "Configuration versions must use semantic version format, e.g. 1.0.0."
});

const nonEmptyStringSchema = z.string().trim().min(1);
const disallowedDomainLeakagePattern = /\ballied(?:\s+metals)?\b/i;

const categorySchema = z.object({
  key: itemKeySchema,
  label: nonEmptyStringSchema,
  description: nonEmptyStringSchema
});

const fieldDefinitionSchema = z.object({
  key: itemKeySchema,
  label: nonEmptyStringSchema,
  type: z.enum(["text", "number", "date", "boolean", "attachment_reference"]),
  sensitive: z.boolean().default(false)
});

const requiredFieldRuleSchema = z.object({
  categoryKey: itemKeySchema,
  fieldKeys: z.array(itemKeySchema).min(1)
});

const routeTargetSchema = z.object({
  key: itemKeySchema,
  label: nonEmptyStringSchema,
  kind: z.enum(["workflow", "queue"])
});

const routingRuleSchema = z.object({
  categoryKey: itemKeySchema,
  routeTargetKey: itemKeySchema,
  requiresAllRequiredFields: z.boolean()
});

const holdReasonSchema = z.object({
  key: itemKeySchema,
  label: nonEmptyStringSchema,
  description: nonEmptyStringSchema
});

const escalationRuleSchema = z.object({
  key: itemKeySchema,
  label: nonEmptyStringSchema,
  holdReasonKey: itemKeySchema,
  triggers: z.array(nonEmptyStringSchema).min(1)
});

const confidencePolicySchema = z
  .object({
    autoRouteMinConfidence: z.number().min(0).max(1),
    staffReviewBelowConfidence: z.number().min(0).max(1),
    humanEscalationBelowConfidence: z.number().min(0).max(1)
  })
  .superRefine((policy, context) => {
    if (policy.humanEscalationBelowConfidence > policy.staffReviewBelowConfidence) {
      context.addIssue({
        code: "custom",
        path: ["humanEscalationBelowConfidence"],
        message: "Human escalation threshold must be less than or equal to staff review threshold."
      });
    }

    if (policy.staffReviewBelowConfidence > policy.autoRouteMinConfidence) {
      context.addIssue({
        code: "custom",
        path: ["staffReviewBelowConfidence"],
        message: "Staff review threshold must be less than or equal to auto-route threshold."
      });
    }
  });

const approvedResponseGuidanceSchema = z.object({
  key: itemKeySchema,
  label: nonEmptyStringSchema,
  guidance: nonEmptyStringSchema,
  prohibitedCommitments: z.array(nonEmptyStringSchema).min(1)
});

export const configReferenceSchema = z.object({
  businessConfigKey: configKeySchema,
  businessConfigVersion: semanticVersionSchema
});

export const businessConfigurationSchema = configReferenceSchema
  .extend({
    displayName: nonEmptyStringSchema,
    segment: configKeySchema,
    status: z.enum(["active", "draft", "archived"]),
    isActive: z.boolean(),
    isDefault: z.boolean(),
    categories: z.array(categorySchema).min(1),
    fieldDefinitions: z.array(fieldDefinitionSchema).min(1),
    requiredFieldRules: z.array(requiredFieldRuleSchema).min(1),
    routeTargets: z.array(routeTargetSchema).min(1),
    routingRules: z.array(routingRuleSchema).min(1),
    holdReasons: z.array(holdReasonSchema).min(1),
    escalationRules: z.array(escalationRuleSchema).min(1),
    confidencePolicy: confidencePolicySchema,
    approvedResponseGuidance: z.array(approvedResponseGuidanceSchema).min(1)
  })
  .superRefine((configuration, context) => {
    if (configuration.isDefault && !configuration.isActive) {
      context.addIssue({
        code: "custom",
        path: ["isDefault"],
        message: "Default configuration versions must also be active."
      });
    }

    requireUniqueKeys(configuration.categories, "categories", context);
    requireUniqueKeys(configuration.fieldDefinitions, "fieldDefinitions", context);
    requireUniqueKeys(configuration.routeTargets, "routeTargets", context);
    requireUniqueKeys(configuration.holdReasons, "holdReasons", context);
    requireUniqueKeys(configuration.escalationRules, "escalationRules", context);
    requireUniqueKeys(configuration.approvedResponseGuidance, "approvedResponseGuidance", context);

    if (containsDisallowedDomainLeakage(configuration)) {
      context.addIssue({
        code: "custom",
        message:
          "Shared business configuration payloads must not contain Allied-specific terms."
      });
    }

    const categoryKeys = new Set(configuration.categories.map((item) => item.key));
    const fieldKeys = new Set(configuration.fieldDefinitions.map((item) => item.key));
    const routeTargetKeys = new Set(configuration.routeTargets.map((item) => item.key));
    const holdReasonKeys = new Set(configuration.holdReasons.map((item) => item.key));

    configuration.requiredFieldRules.forEach((rule, index) => {
      if (!categoryKeys.has(rule.categoryKey)) {
        addReferenceIssue(context, ["requiredFieldRules", index, "categoryKey"], rule.categoryKey);
      }

      rule.fieldKeys.forEach((fieldKey, fieldIndex) => {
        if (!fieldKeys.has(fieldKey)) {
          addReferenceIssue(
            context,
            ["requiredFieldRules", index, "fieldKeys", fieldIndex],
            fieldKey
          );
        }
      });
    });

    configuration.routingRules.forEach((rule, index) => {
      if (!categoryKeys.has(rule.categoryKey)) {
        addReferenceIssue(context, ["routingRules", index, "categoryKey"], rule.categoryKey);
      }

      if (!routeTargetKeys.has(rule.routeTargetKey)) {
        addReferenceIssue(context, ["routingRules", index, "routeTargetKey"], rule.routeTargetKey);
      }
    });

    configuration.escalationRules.forEach((rule, index) => {
      if (!holdReasonKeys.has(rule.holdReasonKey)) {
        addReferenceIssue(context, ["escalationRules", index, "holdReasonKey"], rule.holdReasonKey);
      }
    });
  });

export const businessConfigurationSetSchema = z.array(businessConfigurationSchema).superRefine(
  (configurations, context) => {
    const activeByKey = new Map<string, string[]>();
    const defaultConfigurations = configurations.filter(
      (configuration) => configuration.isActive && configuration.isDefault
    );

    configurations.forEach((configuration, index) => {
      if (configuration.isActive) {
        const activeVersions = activeByKey.get(configuration.businessConfigKey) ?? [];
        activeVersions.push(configuration.businessConfigVersion);
        activeByKey.set(configuration.businessConfigKey, activeVersions);
      }

      if (configuration.isDefault && !configuration.isActive) {
        context.addIssue({
          code: "custom",
          path: [index, "isDefault"],
          message: "Default configuration versions must also be active."
        });
      }
    });

    for (const [configKey, activeVersions] of activeByKey.entries()) {
      if (activeVersions.length > 1) {
        context.addIssue({
          code: "custom",
          message: `Only one active version is allowed for ${configKey}.`
        });
      }
    }

    if (defaultConfigurations.length !== 1) {
      context.addIssue({
        code: "custom",
        message: "Exactly one active default configuration is required."
      });
    }
  }
);

export type ConfigReference = z.infer<typeof configReferenceSchema>;
export type BusinessConfiguration = z.infer<typeof businessConfigurationSchema>;
export type BusinessConfigurationSet = z.infer<typeof businessConfigurationSetSchema>;

function requireUniqueKeys(
  items: Array<{ key: string }>,
  path: string,
  context: z.RefinementCtx
) {
  const seen = new Set<string>();

  items.forEach((item, index) => {
    if (seen.has(item.key)) {
      context.addIssue({
        code: "custom",
        path: [path, index, "key"],
        message: `Duplicate key '${item.key}' is not allowed.`
      });
    }

    seen.add(item.key);
  });
}

function addReferenceIssue(context: z.RefinementCtx, path: Array<string | number>, key: string) {
  context.addIssue({
    code: "custom",
    path,
    message: `Referenced key '${key}' does not exist in this configuration.`
  });
}

function containsDisallowedDomainLeakage(value: unknown): boolean {
  if (typeof value === "string") {
    return disallowedDomainLeakagePattern.test(value);
  }

  if (Array.isArray(value)) {
    return value.some((item) => containsDisallowedDomainLeakage(item));
  }

  if (value && typeof value === "object") {
    return Object.values(value).some((nestedValue) =>
      containsDisallowedDomainLeakage(nestedValue)
    );
  }

  return false;
}
