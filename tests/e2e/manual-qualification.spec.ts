import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

test("staff can manually qualify and route a complete inquiry", async ({ page, request }) => {
  const inquiry = await createInquiry(request, "Need a service visit next week");

  await page.goto(`/inquiries/${inquiry.id}/qualification`);
  await page.getByLabel("Primary category").selectOption("service_job_request");
  await page.getByLabel("Customer or organization").fill("Acme");
  await page.getByLabel("Contact details").fill("mara@example.com");
  await page.getByLabel("Site or location").fill("Warehouse 2");
  await page.getByLabel("Needs or issue description").fill("Inspection");
  await page.getByLabel("Timeline or urgency").fill("Next week");
  await page.getByLabel("Preferred follow-up channel").fill("Email");
  await page.getByLabel("Suggested next action").fill("Assign for service triage.");

  const [saveResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/inquiries/${inquiry.id}/qualification`) &&
        response.request().method() === "PUT"
    ),
    page.getByRole("button", { name: "Save qualification" }).click()
  ]);

  expect(saveResponse.status()).toBe(200);
  await expect(page.getByRole("status")).toContainText("Saved routed decision");

  await page.goto("/inquiries");
  const row = page.getByRole("row").filter({ hasText: inquiry.originalMessage });

  await expect(row).toContainText("Assigned");
  await expect(row).toContainText("Routed: service_operations");
  await expect(row).toContainText("rule_based");
});

test("staff can hold an incomplete inquiry for missing fields", async ({ page, request }) => {
  const inquiry = await createInquiry(request, "Need a project quote");

  await page.goto(`/inquiries/${inquiry.id}/qualification`);
  await page.getByLabel("Primary category").selectOption("project_inquiry");
  await page.getByLabel("Customer or organization").fill("Acme");
  await page.getByLabel("Contact details").fill("mara@example.com");
  await page.getByLabel("Site or location").fill("Warehouse 2");

  const [saveResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/inquiries/${inquiry.id}/qualification`) &&
        response.request().method() === "PUT"
    ),
    page.getByRole("button", { name: "Save qualification" }).click()
  ]);

  expect(saveResponse.status()).toBe(200);
  await expect(page.getByRole("status")).toContainText("Saved held decision");

  await page.goto("/inquiries");
  const row = page.getByRole("row").filter({ hasText: inquiry.originalMessage });

  await expect(row).toContainText("Needs Info");
  await expect(row).toContainText("Held: missing_required_fields");
  await expect(row).toContainText("rule_based");
});

async function createInquiry(request: APIRequestContext, originalMessage: string) {
  const runId = randomUUID();
  const response = await request.post("/api/inquiries", {
    data: {
      source: "manual_entry",
      channel: "demo",
      senderName: `Mara Santos ${runId}`,
      channelMessageId: `qualification-${runId}`,
      originalMessage: `${originalMessage}. Ref ${runId}`
    }
  });

  expect(response.status()).toBe(201);

  const body = await response.json();

  return {
    id: body.inquiry.id as string,
    originalMessage: body.inquiry.originalMessage as string
  };
}
