import { expect, test } from "@playwright/test";

test("configuration reference renders both seeded configurations", async ({ page }) => {
  await page.goto("/configuration");

  await expect(page.getByRole("heading", { name: "Active Business Rules" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Generic Operations Demo" })).toBeVisible();
  await expect(page.getByText("generic-operations-demo@1.0.0").first()).toBeVisible();
  await expect(page.getByText("Home Services Demo")).toBeVisible();
  await expect(page.getByText("home-services-demo@1.0.0")).toBeVisible();
  await expect(page.getByText("Active").first()).toBeVisible();
  await expect(page.getByText("Default", { exact: true })).toBeVisible();
  await expect(page.getByText("Sales or product inquiry", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Sales or product inquiry: Customer or organization/)
  ).toBeVisible();
  await expect(
    page.getByText(/Sales or product inquiry -> Sales intake workflow/)
  ).toBeVisible();
  await expect(page.getByText("Dispatch queue", { exact: true })).toBeVisible();
  await expect(page.getByText(/Commitment review -> Commitment requested/)).toBeVisible();
  await expect(page.getByText("Auto-route min").first()).toBeVisible();
  await expect(page.getByText("0.85").first()).toBeVisible();
  await expect(page.getByText("Approved guidance").first()).toBeVisible();
  await expect(page.getByText(/Prohibited commitments: quote/)).toBeVisible();
});
