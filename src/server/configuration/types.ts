import type { BusinessConfiguration } from "./schema";

export type { BusinessConfiguration, BusinessConfigurationSet, ConfigReference } from "./schema";

export type StoredBusinessConfigVersion = {
  id: string;
  config: BusinessConfiguration;
  payloadHash: string;
  createdAt?: Date;
  activatedAt?: Date | null;
};

export interface ConfigurationRepository {
  listVersions(): Promise<StoredBusinessConfigVersion[]>;
  getVersion(
    businessConfigKey: string,
    businessConfigVersion: string
  ): Promise<StoredBusinessConfigVersion | null>;
  createVersion(
    config: BusinessConfiguration,
    payloadHash: string
  ): Promise<StoredBusinessConfigVersion>;
  ensureVersionState(config: BusinessConfiguration): Promise<StoredBusinessConfigVersion>;
}

export class ConfigurationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationValidationError";
  }
}

export class ConfigurationImmutableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationImmutableError";
  }
}
