import { createHash } from "node:crypto";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "./seed-data";
import {
  businessConfigurationSchema,
  businessConfigurationSetSchema,
  type BusinessConfiguration
} from "./schema";
import {
  ConfigurationImmutableError,
  ConfigurationValidationError,
  type ConfigurationRepository
} from "./types";
import { getConfigurationRepository } from "./repository";

export async function listBusinessConfigurations(repository = getConfigurationRepository()) {
  return (await repository.listVersions()).map((version) => version.config);
}

export async function listActiveBusinessConfigurations(repository = getConfigurationRepository()) {
  return (await listBusinessConfigurations(repository)).filter((config) => config.isActive);
}

export async function getBusinessConfigVersion(
  businessConfigKey: string,
  businessConfigVersion: string,
  repository = getConfigurationRepository()
) {
  return (await repository.getVersion(businessConfigKey, businessConfigVersion))?.config ?? null;
}

export async function getActiveBusinessConfigVersion(
  businessConfigKey: string,
  repository = getConfigurationRepository()
) {
  const activeVersions = (await listActiveBusinessConfigurations(repository)).filter(
    (config) => config.businessConfigKey === businessConfigKey
  );

  if (activeVersions.length > 1) {
    throw new ConfigurationValidationError(
      `Multiple active versions found for ${businessConfigKey}.`
    );
  }

  return activeVersions[0] ?? null;
}

export async function getDefaultBusinessConfig(repository = getConfigurationRepository()) {
  const defaultVersions = (await listActiveBusinessConfigurations(repository)).filter(
    (config) => config.isDefault
  );

  if (defaultVersions.length !== 1) {
    throw new ConfigurationValidationError(
      `Expected exactly one active default configuration, found ${defaultVersions.length}.`
    );
  }

  return defaultVersions[0];
}

export async function getConfigurationReferenceView(repository = getConfigurationRepository()) {
  return {
    defaultConfiguration: await getDefaultBusinessConfig(repository),
    configurations: await listBusinessConfigurations(repository)
  };
}

export async function seedBusinessConfigurations(
  repository: ConfigurationRepository,
  configurations: BusinessConfiguration[] = SEEDED_BUSINESS_CONFIGURATIONS
) {
  const parsedConfigurations = businessConfigurationSetSchema.parse(configurations);

  for (const config of parsedConfigurations) {
    const existingVersion = await repository.getVersion(
      config.businessConfigKey,
      config.businessConfigVersion
    );
    const nextHash = hashConfiguration(config);

    if (existingVersion) {
      if (existingVersion.payloadHash !== nextHash) {
        throw new ConfigurationImmutableError(
          `${config.businessConfigKey}@${config.businessConfigVersion} already exists with different content. Create a new version instead.`
        );
      }

      await repository.ensureVersionState(config);
      continue;
    }

    await repository.createVersion(config, nextHash);
  }
}

export async function createBusinessConfigVersion(
  config: BusinessConfiguration,
  repository: ConfigurationRepository
) {
  const parsedConfig = businessConfigurationSchema.parse(config);
  const existingVersion = await repository.getVersion(
    parsedConfig.businessConfigKey,
    parsedConfig.businessConfigVersion
  );

  if (existingVersion) {
    throw new ConfigurationImmutableError(
      `${parsedConfig.businessConfigKey}@${parsedConfig.businessConfigVersion} already exists.`
    );
  }

  return repository.createVersion(parsedConfig, hashConfiguration(parsedConfig));
}

export async function updateBusinessConfigVersionPayload(): Promise<never> {
  throw new ConfigurationImmutableError(
    "BusinessConfigVersion payloads are append-only. Create a new version instead."
  );
}

export function hashConfiguration(config: BusinessConfiguration) {
  return createHash("sha256").update(stableStringify(config)).digest("hex");
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nestedValue]) => `${JSON.stringify(key)}:${stableStringify(nestedValue)}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}
