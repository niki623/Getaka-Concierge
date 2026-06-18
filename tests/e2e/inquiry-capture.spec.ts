import { expect, test } from "@playwright/test";

test("staff can create a demo inquiry and find it in the inquiry log", async ({ page }) => {
  const runId = Date.now().toString();
  const senderName = `Mara Santos ${runId}`;
  const originalMessage = `Hi, I need help with a job next week. Ref ${runId}`;
  const channelMessageId = `demo-mid-${runId}`;

  await page.goto("/intake");

  await page.getByLabel("Sender name").fill(senderName);
  await page.getByLabel("Channel message id").fill(channelMessageId);
  await page.getByLabel("Original message").fill(originalMessage);
  await page.getByLabel("Attachment type").selectOption("photo");
  await page.getByLabel("Attachment label").fill("Site image mentioned");
  await page.getByLabel("Attachment note").fill("Customer said photos are available.");

  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/inquiries") && response.request().method() === "POST"
    ),
    page.getByRole("button", { name: "Create inquiry" }).click()
  ]);

  expect(createResponse.status()).toBe(201);
  await expect(page.getByRole("status")).toContainText("Inquiry captured");

  await page.getByLabel("Sender name").fill(`${senderName} retry`);
  await page.getByLabel("Channel message id").fill(channelMessageId);
  await page.getByLabel("Original message").fill(`${originalMessage} retry should not overwrite`);

  const [duplicateResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/inquiries") && response.request().method() === "POST"
    ),
    page.getByRole("button", { name: "Create inquiry" }).click()
  ]);

  expect(duplicateResponse.status()).toBe(200);
  await expect(page.getByRole("status")).toContainText("Existing inquiry referenced");

  await page.goto("/inquiries");

  await expect(page.getByRole("heading", { name: "Inquiry Log" })).toBeVisible();
  const matchingRows = page.getByRole("row").filter({ hasText: senderName });
  const createdRow = matchingRows.first();

  await expect(matchingRows).toHaveCount(1);
  await expect(createdRow).toBeVisible();
  await expect(createdRow).toContainText(originalMessage);
  await expect(createdRow).toContainText("1 noted: photo - Site image mentioned");
  await expect(createdRow).toContainText("Reference only");
  await expect(createdRow).toContainText("Unique");
  await expect(createdRow).toContainText("New");
  await expect(createdRow).toContainText("generic-operations-demo@1.0.0");
});
