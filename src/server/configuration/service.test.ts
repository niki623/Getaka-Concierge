import { describe, expect, it } from "vitest";
import { SEEDED_BUSINESS_CONFIGURATIONS } from "./seed-data";
import {
  createBusinessConfigVersion,
  getActiveBusinessConfigVersion,
  getBusinessConfigVersion,
  getDefaultBusinessConfig,
  hashConfiguration,
  listActiveBusinessConfigurations,
  listBusinessConfigurations,
  seedBusinessConfigurations,
  updateBusinessConfigVersionPayload
} from "./service";
import { InMemoryConfigurationRepository } from "./repository";

describe("configuration service", () => {
  it("lists configurations and selects the explicit active default", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    const configurations = await listBusinessConfigurations(repository);
    const activeConfigurations = await listActiveBusinessConfigurations(repository);
    const defaultConfiguration = await getDefaultBusinessConfig(repository);

    expect(configurations).toHaveLength(2);
    expect(activeConfigurations).toHaveLength(2);
    expect(defaultConfiguration.businessConfigKey).toBe("generic-operations-demo");
    expect(defaultConfiguration.businessConfigVersion).toBe("1.0.0");
  });

  it("gets active and historical versions by stable key and version", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        businessConfigVersion: "1.1.0",
        isActive: false,
        isDefault: false
      },
      repository
    );

    const activeVersion = await getActiveBusinessConfigVersion("generic-operations-demo", repository);
    const historicalVersion = await getBusinessConfigVersion(
      "generic-operations-demo",
      "1.1.0",
      repository
    );

    expect(activeVersion?.businessConfigVersion).toBe("1.0.0");
    expect(historicalVersion?.businessConfigVersion).toBe("1.1.0");
  });

  it("returns null for missing config versions", async () => {
    const repository = InMemoryConfigurationRepository.seeded();

    await expect(getBusinessConfigVersion("missing-demo", "1.0.0", repository)).resolves.toBeNull();
  });

  it("moves the active pointer when a new active version is created", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        businessConfigVersion: "1.1.0",
        isDefault: false
      },
      repository
    );

    const activeVersion = await getActiveBusinessConfigVersion("generic-operations-demo", repository);
    const oldVersion = await getBusinessConfigVersion(
      "generic-operations-demo",
      "1.0.0",
      repository
    );

    expect(activeVersion?.businessConfigVersion).toBe("1.1.0");
    expect(oldVersion?.isActive).toBe(false);
  });

  it("repairs active and default pointers when reseeding matching immutable payloads", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[0],
        businessConfigVersion: "1.1.0",
        isDefault: false
      },
      repository
    );

    await seedBusinessConfigurations(repository);

    const activeVersion = await getActiveBusinessConfigVersion("generic-operations-demo", repository);
    const defaultConfiguration = await getDefaultBusinessConfig(repository);

    expect(activeVersion?.businessConfigVersion).toBe("1.0.0");
    expect(defaultConfiguration.businessConfigKey).toBe("generic-operations-demo");
    expect(defaultConfiguration.businessConfigVersion).toBe("1.0.0");
  });

  it("does not expose mutable nested seed payload references from the in-memory repository", async () => {
    const repository = InMemoryConfigurationRepository.seeded();
    const configurations = await listBusinessConfigurations(repository);

    configurations[0].categories[0].label = "Mutated outside repository";

    const reloadedConfiguration = await getBusinessConfigVersion(
      "generic-operations-demo",
      "1.0.0",
      repository
    );

    expect(reloadedConfiguration?.categories[0].label).toBe("Sales or product inquiry");
  });

  it("moves the single default pointer when a new default config is created", async () => {
    const repository = new InMemoryConfigurationRepository();
    await seedBusinessConfigurations(repository);

    await createBusinessConfigVersion(
      {
        ...SEEDED_BUSINESS_CONFIGURATIONS[1],
        businessConfigVersion: "1.1.0",
        isActive: true,
        isDefault: true
      },
      repository
    );

    const defaultConfiguration = await getDefaultBusinessConfig(repository);
    const oldDefault = await getBusinessConfigVersion(
      "generic-operations-demo",
      "1.0.0",
      repository
    );

    expect(defaultConfiguration.businessConfigKey).toBe("home-services-demo");
    expect(defaultConfiguration.businessConfigVersion).toBe("1.1.0");
    expect(oldDefault?.isDefault).toBe(false);
  });

  it("hashes configuration payloads canonically", () => {
    const originalConfig = SEEDED_BUSINESS_CONFIGURATIONS[0];
    const reorderedConfig = Object.fromEntries(
      Object.entries(originalConfig).reverse()
    ) as typeof originalConfig;

    expect(hashConfiguration(reorderedConfig)).toBe(hashConfiguration(originalConfig));
  });

  it("rejects mutation of existing version payloads through service APIs", async () => {
    await expect(updateBusinessConfigVersionPayload()).rejects.toThrow(/append-only/);
  });
});
