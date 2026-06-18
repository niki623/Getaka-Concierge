import { PrismaClient } from "@prisma/client";
import { beforeAll, beforeEach, describe, expect, it, afterAll } from "vitest";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "../../src/server/configuration/seed-data";
import {
  InMemoryConfigurationRepository,
  PrismaConfigurationRepository
} from "../../src/server/configuration/repository";
import {
  createBusinessConfigVersion,
  getActiveBusinessConfigVersion,
  getBusinessConfigVersion,
  getDefaultBusinessConfig,
  seedBusinessConfigurations
} from "../../src/server/configuration/service";

describe("configuration seed repository contract", () => {
  it("seeds both configurations idempotently", async () => {
    const repository = new InMemoryConfigurationRepository();

    await seedBusinessConfigurations(repository);
    await seedBusinessConfigurations(repository);

    const versions = await repository.listVersions();

    expect(versions).toHaveLength(2);
    expect(versions.map((version) => version.config.businessConfigKey)).toEqual([
      "generic-operations-demo",
      "home-services-demo"
    ]);
  });

  it("keeps the explicit default independent of latest-created order", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);
    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[1],
        businessConfigVersion: "1.1.0",
        isActive: false,
        isDefault: false
      },
      repository
    );

    const defaultConfiguration = await getDefaultBusinessConfig(repository);

    expect(defaultConfiguration.businessConfigKey).toBe("generic-operations-demo");
    expect(defaultConfiguration.businessConfigVersion).toBe("1.0.0");
  });

  it("rejects reseeding changed content for the same key and version", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    const changedSeed = [
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        displayName: "Changed Generic Operations Demo"
      },
      SEEDED_BUSINESS_CONFIGURATIONS[1]
    ];

    await expect(seedBusinessConfigurations(repository, changedSeed)).rejects.toThrow(
      /already exists with different content/
    );
  });

  it("allows creating a new version without changing the historical version", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        businessConfigVersion: "1.1.0",
        displayName: "Generic Operations Demo v1.1",
        isActive: false,
        isDefault: false
      },
      repository
    );

    const oldVersion = await getBusinessConfigVersion("generic-operations-demo", "1.0.0", repository);
    const newVersion = await getBusinessConfigVersion("generic-operations-demo", "1.1.0", repository);

    expect(oldVersion?.displayName).toBe("Generic Operations Demo");
    expect(newVersion?.displayName).toBe("Generic Operations Demo v1.1");
  });
});

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeWithPostgres = testDatabaseUrl ? describe : describe.skip;

describeWithPostgres("configuration seed Prisma/PostgreSQL contract", () => {
  let prisma: PrismaClient;
  let repository: PrismaConfigurationRepository;

  beforeAll(() => {
    prisma = new PrismaClient({
      datasources: {
        db: {
          url: testDatabaseUrl ?? ""
        }
      }
    });
    repository = new PrismaConfigurationRepository(prisma);
  });

  beforeEach(async () => {
    await prisma.businessConfigVersion.deleteMany();
    await prisma.businessConfig.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("seeds both configurations idempotently through Prisma", async () => {
    await seedBusinessConfigurations(repository);
    await seedBusinessConfigurations(repository);

    const versions = await repository.listVersions();
    const activeRows = await prisma.businessConfigVersion.findMany({
      where: { isActive: true },
      orderBy: { businessConfigKey: "asc" }
    });
    const defaultRows = await prisma.businessConfigVersion.findMany({
      where: { isDefault: true }
    });

    expect(versions).toHaveLength(2);
    expect(activeRows.map((row) => row.businessConfigKey)).toEqual([
      "generic-operations-demo",
      "home-services-demo"
    ]);
    expect(defaultRows).toHaveLength(1);
    expect(defaultRows[0].businessConfigKey).toBe("generic-operations-demo");
  });

  it("repairs drifted active/default parent pointers when reseeding matching payloads", async () => {
    await seedBusinessConfigurations(repository);

    await prisma.businessConfig.update({
      where: { key: "generic-operations-demo" },
      data: { activeVersion: null, isDefault: false }
    });
    await prisma.businessConfigVersion.update({
      where: {
        businessConfigKey_businessConfigVersion: {
          businessConfigKey: "generic-operations-demo",
          businessConfigVersion: "1.0.0"
        }
      },
      data: { isActive: false, isDefault: false, activatedAt: null }
    });

    await seedBusinessConfigurations(repository);

    const activeVersion = await getActiveBusinessConfigVersion("generic-operations-demo", repository);
    const defaultConfiguration = await getDefaultBusinessConfig(repository);
    const persistedVersion = await prisma.businessConfigVersion.findUniqueOrThrow({
      where: {
        businessConfigKey_businessConfigVersion: {
          businessConfigKey: "generic-operations-demo",
          businessConfigVersion: "1.0.0"
        }
      }
    });

    expect(activeVersion?.businessConfigVersion).toBe("1.0.0");
    expect(defaultConfiguration.businessConfigKey).toBe("generic-operations-demo");
    expect(persistedVersion.isActive).toBe(true);
    expect(persistedVersion.isDefault).toBe(true);
  });

  it("clears old active version row flags when a new active version is created", async () => {
    await seedBusinessConfigurations(repository);
    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        businessConfigVersion: "1.1.0",
        isDefault: false
      },
      repository
    );

    const activeRows = await prisma.businessConfigVersion.findMany({
      where: { businessConfigKey: "generic-operations-demo", isActive: true }
    });
    const oldVersion = await prisma.businessConfigVersion.findUniqueOrThrow({
      where: {
        businessConfigKey_businessConfigVersion: {
          businessConfigKey: "generic-operations-demo",
          businessConfigVersion: "1.0.0"
        }
      }
    });

    expect(activeRows).toHaveLength(1);
    expect(activeRows[0].businessConfigVersion).toBe("1.1.0");
    expect(oldVersion.isActive).toBe(false);
    expect(oldVersion.isDefault).toBe(false);
  });

  it("preserves the active parent pointer when reseeding an inactive historical version", async () => {
    const inactiveHistoricalVersion = {
      ...SEEDED_BUSINESS_CONFIGURATIONS[0],
      businessConfigVersion: "1.1.0",
      displayName: "Generic Operations Demo v1.1",
      isActive: false,
      isDefault: false
    };

    await seedBusinessConfigurations(repository);
    await createBusinessConfigVersion(inactiveHistoricalVersion, repository);
    await seedBusinessConfigurations(repository, [
      ...SEEDED_BUSINESS_CONFIGURATIONS,
      inactiveHistoricalVersion
    ]);

    const activeVersion = await getActiveBusinessConfigVersion("generic-operations-demo", repository);
    const defaultConfiguration = await getDefaultBusinessConfig(repository);
    const parentRow = await prisma.businessConfig.findUniqueOrThrow({
      where: { key: "generic-operations-demo" }
    });

    expect(activeVersion?.businessConfigVersion).toBe("1.0.0");
    expect(defaultConfiguration.businessConfigKey).toBe("generic-operations-demo");
    expect(parentRow.activeVersion).toBe("1.0.0");
    expect(parentRow.isDefault).toBe(true);
  });
});
