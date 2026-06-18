import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "./seed-data";
import { businessConfigurationSchema } from "./schema";

describe("businessConfigurationSchema", () => {
  it("validates both seeded business configurations", () => {
    expect(() => {
      SEEDED_BUSINESS_CONFIGURATIONS.forEach((config) => businessConfigurationSchema.parse(config));
    }).not.toThrow();
  });

  it("rejects missing required arrays", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.categories = [];

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow();
  });

  it("rejects duplicate category keys", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.categories = [
      invalidConfig.categories[0],
      { ...invalidConfig.categories[0] }
    ];

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow(/Duplicate key/);
  });

  it("rejects duplicate escalation rule keys", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.escalationRules = [
      invalidConfig.escalationRules[0],
      { ...invalidConfig.escalationRules[0] }
    ];

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow(/Duplicate key/);
  });

  it("rejects invalid semantic versions", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.businessConfigVersion = "v1";

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow(/semantic version/);
  });

  it("rejects out-of-range confidence thresholds", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.confidencePolicy.autoRouteMinConfidence = 1.1;

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow();
  });

  it("rejects empty approved guidance", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.approvedResponseGuidance[0].guidance = "";

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow();
  });

  it("rejects default versions that are not active", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.isActive = false;
    invalidConfig.isDefault = true;

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow(/must also be active/);
  });

  it("rejects references to nonexistent categories, fields, routes, or hold reasons", () => {
    const invalidCategoryReference = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidCategoryReference.requiredFieldRules[0].categoryKey = "missing_category";

    const invalidFieldReference = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidFieldReference.requiredFieldRules[0].fieldKeys = ["missing_field"];

    const invalidRouteReference = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidRouteReference.routingRules[0].routeTargetKey = "missing_route";

    const invalidHoldReference = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidHoldReference.escalationRules[0].holdReasonKey = "missing_hold_reason";

    expect(() => businessConfigurationSchema.parse(invalidCategoryReference)).toThrow();
    expect(() => businessConfigurationSchema.parse(invalidFieldReference)).toThrow();
    expect(() => businessConfigurationSchema.parse(invalidRouteReference)).toThrow();
    expect(() => businessConfigurationSchema.parse(invalidHoldReference)).toThrow();
  });

  it("does not leak Allied-specific keys into seeded configuration data or services", () => {
    const serviceSource = readFileSync("src/server/configuration/service.ts", "utf8");
    const seedSource = readFileSync("src/server/configuration/seed-data.ts", "utf8");

    expect(`${serviceSource}\n${seedSource}`).not.toMatch(/allied/i);
  });

  it("rejects Allied-specific payload terms", () => {
    const invalidConfig = structuredClone(SEEDED_BUSINESS_CONFIGURATIONS[0]);
    invalidConfig.categories[0].label = "Allied Metals project inquiry";

    expect(() => businessConfigurationSchema.parse(invalidConfig)).toThrow(/Allied-specific/);
  });

  it("keeps active/default selection backed by the parent config migration", () => {
    const prismaSchema = readFileSync("prisma/schema.prisma", "utf8");
    const migrationSource = readFileSync("prisma/migrations/0001_init/migration.sql", "utf8");

    expect(prismaSchema).toMatch(/model BusinessConfig[\s\S]*activeVersion\s+String\?/);
    expect(prismaSchema).toMatch(/model BusinessConfig[\s\S]*isDefault\s+Boolean/);
    expect(migrationSource).toContain("BusinessConfig_single_default_active_idx");
    expect(migrationSource).toContain("BusinessConfigVersion_single_active_per_key_idx");
    expect(migrationSource).toContain("BusinessConfigVersion_single_default_active_idx");
    expect(migrationSource).toContain('WHERE "isDefault" = true');
  });
});
