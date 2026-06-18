import type { BusinessConfig, BusinessConfigVersion, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "./seed-data";
import {
  businessConfigurationSchema,
  businessConfigurationSetSchema,
  type BusinessConfiguration
} from "./schema";
import {
  ConfigurationValidationError,
  type ConfigurationRepository,
  type StoredBusinessConfigVersion
} from "./types";
import { hashConfiguration } from "./service";

export class InMemoryConfigurationRepository implements ConfigurationRepository {
  private readonly versions = new Map<string, StoredBusinessConfigVersion>();
  private readonly activeVersionByKey = new Map<string, string>();
  private defaultReference: { businessConfigKey: string; businessConfigVersion: string } | null =
    null;

  static seeded(configurations: BusinessConfiguration[] = SEEDED_BUSINESS_CONFIGURATIONS) {
    businessConfigurationSetSchema.parse(configurations);
    const repository = new InMemoryConfigurationRepository();

    for (const config of configurations) {
      const parsed = businessConfigurationSchema.parse(config);
      repository.createStoredVersion(parsed, {
        id: configurationVersionId(parsed.businessConfigKey, parsed.businessConfigVersion),
        payloadHash: hashConfiguration(parsed),
        createdAt: new Date("2026-06-15T00:00:00.000Z"),
        activatedAt: parsed.isActive ? new Date("2026-06-15T00:00:00.000Z") : null
      });
    }

    return repository;
  }

  async listVersions() {
    return [...this.versions.values()].sort((left, right) =>
      versionKey(left.config.businessConfigKey, left.config.businessConfigVersion).localeCompare(
        versionKey(right.config.businessConfigKey, right.config.businessConfigVersion)
      )
    ).map((version) => this.materializeVersion(version));
  }

  async getVersion(businessConfigKey: string, businessConfigVersion: string) {
    const storedVersion = this.versions.get(versionKey(businessConfigKey, businessConfigVersion));

    return storedVersion ? this.materializeVersion(storedVersion) : null;
  }

  async createVersion(config: BusinessConfiguration, payloadHash: string) {
    const key = versionKey(config.businessConfigKey, config.businessConfigVersion);

    if (this.versions.has(key)) {
      throw new Error(`Configuration version already exists: ${key}`);
    }

    return this.createStoredVersion(config, {
      id: configurationVersionId(config.businessConfigKey, config.businessConfigVersion),
      payloadHash,
      createdAt: new Date(),
      activatedAt: config.isActive ? new Date() : null
    });
  }

  async ensureVersionState(config: BusinessConfiguration) {
    const key = versionKey(config.businessConfigKey, config.businessConfigVersion);
    const storedVersion = this.versions.get(key);

    if (!storedVersion) {
      throw new ConfigurationValidationError(`Configuration version does not exist: ${key}`);
    }

    if (config.isActive) {
      this.activeVersionByKey.set(config.businessConfigKey, config.businessConfigVersion);
    } else if (this.activeVersionByKey.get(config.businessConfigKey) === config.businessConfigVersion) {
      this.activeVersionByKey.delete(config.businessConfigKey);
    }

    if (config.isDefault) {
      this.defaultReference = {
        businessConfigKey: config.businessConfigKey,
        businessConfigVersion: config.businessConfigVersion
      };
    } else if (
      this.defaultReference?.businessConfigKey === config.businessConfigKey &&
      this.defaultReference.businessConfigVersion === config.businessConfigVersion
    ) {
      this.defaultReference = null;
    }

    return this.materializeVersion(storedVersion);
  }

  private createStoredVersion(
    config: BusinessConfiguration,
    metadata: Omit<StoredBusinessConfigVersion, "config">
  ) {
    const storedVersion = {
      ...metadata,
      config: cloneBusinessConfiguration(config)
    };

    this.versions.set(versionKey(config.businessConfigKey, config.businessConfigVersion), storedVersion);

    if (config.isActive) {
      this.activeVersionByKey.set(config.businessConfigKey, config.businessConfigVersion);
    }

    if (config.isDefault) {
      this.defaultReference = {
        businessConfigKey: config.businessConfigKey,
        businessConfigVersion: config.businessConfigVersion
      };
    }

    return this.materializeVersion(storedVersion);
  }

  private materializeVersion(version: StoredBusinessConfigVersion): StoredBusinessConfigVersion {
    const businessConfigKey = version.config.businessConfigKey;
    const businessConfigVersion = version.config.businessConfigVersion;
    const isActive = this.activeVersionByKey.get(businessConfigKey) === businessConfigVersion;
    const isDefault =
      isActive &&
      this.defaultReference?.businessConfigKey === businessConfigKey &&
      this.defaultReference.businessConfigVersion === businessConfigVersion;

    return {
      ...version,
      config: {
        ...cloneBusinessConfiguration(version.config),
        isActive,
        isDefault
      },
      activatedAt: isActive ? version.activatedAt : null
    };
  }
}

export class PrismaConfigurationRepository implements ConfigurationRepository {
  constructor(private readonly client: PrismaClient) {}

  async listVersions() {
    const rows = await this.client.businessConfigVersion.findMany({
      include: { businessConfig: true },
      orderBy: [
        { businessConfigKey: "asc" },
        { businessConfigVersion: "asc" }
      ]
    });

    return rows.map(materializePrismaVersion);
  }

  async getVersion(businessConfigKey: string, businessConfigVersion: string) {
    const row = await this.client.businessConfigVersion.findUnique({
      include: { businessConfig: true },
      where: {
        businessConfigKey_businessConfigVersion: {
          businessConfigKey,
          businessConfigVersion
        }
      }
    });

    if (!row) {
      return null;
    }

    return materializePrismaVersion(row);
  }

  async createVersion(config: BusinessConfiguration, payloadHash: string) {
    const row = await this.client.$transaction(async (transaction) => {
      if (config.isDefault) {
        await transaction.businessConfig.updateMany({
          where: { isDefault: true, key: { not: config.businessConfigKey } },
          data: { isDefault: false }
        });

        await transaction.businessConfigVersion.updateMany({
          where: { isDefault: true },
          data: { isDefault: false }
        });
      }

      if (config.isActive) {
        await transaction.businessConfigVersion.updateMany({
          where: { businessConfigKey: config.businessConfigKey, isActive: true },
          data: {
            isActive: false,
            isDefault: false,
            activatedAt: null
          }
        });
      }

      await transaction.businessConfig.upsert({
        where: { key: config.businessConfigKey },
        create: {
          key: config.businessConfigKey,
          displayName: config.displayName,
          segment: config.segment,
          activeVersion: config.isActive ? config.businessConfigVersion : null,
          isDefault: config.isDefault
        },
        update: {
          displayName: config.displayName,
          segment: config.segment,
          activeVersion: config.isActive ? config.businessConfigVersion : undefined,
          isDefault: config.isActive ? config.isDefault : undefined
        }
      });

      const createdVersion = await transaction.businessConfigVersion.create({
        data: {
          businessConfigKey: config.businessConfigKey,
          businessConfigVersion: config.businessConfigVersion,
          displayName: config.displayName,
          segment: config.segment,
          status: config.status,
          isActive: config.isActive,
          isDefault: config.isDefault,
          activatedAt: config.isActive ? new Date() : null,
          payload: config,
          payloadHash
        },
        include: { businessConfig: true }
      });

      return createdVersion;
    });

    return materializePrismaVersion(row);
  }

  async ensureVersionState(config: BusinessConfiguration) {
    const row = await this.client.$transaction(async (transaction) => {
      const existingVersion = await transaction.businessConfigVersion.findUnique({
        include: { businessConfig: true },
        where: {
          businessConfigKey_businessConfigVersion: {
            businessConfigKey: config.businessConfigKey,
            businessConfigVersion: config.businessConfigVersion
          }
        }
      });

      if (!existingVersion) {
        throw new ConfigurationValidationError(
          `Configuration version does not exist: ${config.businessConfigKey}@${config.businessConfigVersion}`
        );
      }

      if (config.isDefault) {
        await transaction.businessConfig.updateMany({
          where: { isDefault: true, key: { not: config.businessConfigKey } },
          data: { isDefault: false }
        });

        await transaction.businessConfigVersion.updateMany({
          where: { isDefault: true },
          data: { isDefault: false }
        });
      }

      if (config.isActive) {
        await transaction.businessConfigVersion.updateMany({
          where: {
            businessConfigKey: config.businessConfigKey,
            isActive: true,
            businessConfigVersion: { not: config.businessConfigVersion }
          },
          data: {
            isActive: false,
            isDefault: false,
            activatedAt: null
          }
        });
      }

      const isCurrentlyActiveParent =
        existingVersion.businessConfig.activeVersion === config.businessConfigVersion;
      const parentState = config.isActive
        ? {
            activeVersion: config.businessConfigVersion,
            isDefault: config.isDefault
          }
        : isCurrentlyActiveParent
          ? {
              activeVersion: null,
              isDefault: false
            }
          : {};

      await transaction.businessConfig.update({
        where: { key: config.businessConfigKey },
        data: {
          displayName: config.displayName,
          segment: config.segment,
          ...parentState
        }
      });

      await transaction.businessConfigVersion.update({
        where: {
          businessConfigKey_businessConfigVersion: {
            businessConfigKey: config.businessConfigKey,
            businessConfigVersion: config.businessConfigVersion
          }
        },
        data: {
          isActive: config.isActive,
          isDefault: config.isActive && config.isDefault,
          activatedAt: config.isActive
            ? existingVersion.activatedAt ?? new Date()
            : null
        }
      });

      return transaction.businessConfigVersion.findUniqueOrThrow({
        include: { businessConfig: true },
        where: {
          businessConfigKey_businessConfigVersion: {
            businessConfigKey: config.businessConfigKey,
            businessConfigVersion: config.businessConfigVersion
          }
        }
      });
    });

    return materializePrismaVersion(row);
  }
}

let fallbackRepository: ConfigurationRepository | null = null;

export function getConfigurationRepository(): ConfigurationRepository {
  if (process.env.DATABASE_URL) {
    return new PrismaConfigurationRepository(prisma);
  }

  if (process.env.NODE_ENV === "production") {
    throw new ConfigurationValidationError(
      "DATABASE_URL is required for persisted business configuration access."
    );
  }

  fallbackRepository ??= InMemoryConfigurationRepository.seeded();
  return fallbackRepository;
}

function versionKey(businessConfigKey: string, businessConfigVersion: string) {
  return `${businessConfigKey}@${businessConfigVersion}`;
}

function configurationVersionId(businessConfigKey: string, businessConfigVersion: string) {
  return `config-version-${businessConfigKey}-${businessConfigVersion.replace(/\./g, "-")}`;
}

type BusinessConfigVersionWithParent = BusinessConfigVersion & {
  businessConfig: BusinessConfig;
};

function materializePrismaVersion(row: BusinessConfigVersionWithParent): StoredBusinessConfigVersion {
  const parsedConfig = businessConfigurationSchema.parse(row.payload);
  const isActive = row.businessConfig.activeVersion === row.businessConfigVersion;
  const isDefault = isActive && row.businessConfig.isDefault;

  return {
    id: row.id,
    config: {
      ...parsedConfig,
      isActive,
      isDefault
    },
    payloadHash: row.payloadHash,
    createdAt: row.createdAt,
    activatedAt: isActive ? row.activatedAt : null
  };
}

function cloneBusinessConfiguration(config: BusinessConfiguration): BusinessConfiguration {
  return businessConfigurationSchema.parse(structuredClone(config));
}
