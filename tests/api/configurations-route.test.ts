import { describe, expect, it } from "vitest";
import * as configurationsRoute from "../../src/app/api/configurations/route";
import { businessConfigurationSchema } from "../../src/server/configuration/schema";

describe("GET /api/configurations", () => {
  it("returns schema-valid configuration reference data", async () => {
    const response = await configurationsRoute.GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.defaultConfiguration.businessConfigKey).toBe("generic-operations-demo");
    expect(body.configurations).toHaveLength(2);
    body.configurations.forEach((configuration: unknown) => {
      expect(() => businessConfigurationSchema.parse(configuration)).not.toThrow();
    });
  });

  it("does not expose mutation handlers", () => {
    expect("POST" in configurationsRoute).toBe(false);
    expect("PATCH" in configurationsRoute).toBe(false);
    expect("PUT" in configurationsRoute).toBe(false);
    expect("DELETE" in configurationsRoute).toBe(false);
  });
});
