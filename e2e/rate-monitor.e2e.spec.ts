import { test, expect, type Page } from "@playwright/test";
import { legacyAccount } from "./legacy-account-helpers";
import { addCashAccount } from "./saved-navigation";

async function seedListedCatalogue(page: Page, ratePct = 4.1) {
  await page.route("**/api/rates/catalogue", async route => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        checkedAt: "2026-12-04T12:00:00.000Z",
        attribution: "Rates powered by DepositScout — depositscout.com",
        products: [{
          sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa",
          accountName: "Smart Saver", accountType: "Easy Access", ratePct,
          accessKind: "easy", lastCheckedAt: "2026-12-01T09:00:00.000Z",
        }],
      }),
    });
  });
}

async function addZopaAtSeven(page: Page) {
  await addCashAccount(page, true);
  await page.getByLabel("Provider", { exact: true }).selectOption("Zopa");
  await page.getByLabel("Balance", { exact: true }).fill("3000");
  await page.getByLabel("Rate", { exact: true }).fill("7");
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

test("listed rate notice confirms into rate history with DepositScout attribution", async ({ page }) => {
  await seedListedCatalogue(page);
  await legacyAccount(page, "ratemonitor");
  await addZopaAtSeven(page);
  const notice = page.getByRole("region", { name: "Listed rate update", exact: true });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("listed at 4.1% AER");
  await expect(notice).toContainText("Rates powered by DepositScout");
  await notice.getByRole("button", { name: "Confirm listed rate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Rate history", exact: true })).toBeVisible();
  await expect(page.getByText("Listed rate")).toBeVisible();
  await expect(page.getByText("4.1%", { exact: true })).toBeVisible();
});

test("listed rate notice can be dismissed without changing the saved rate", async ({ page }) => {
  await seedListedCatalogue(page, 5);
  await legacyAccount(page, "ratedismiss");
  await addZopaAtSeven(page);
  const notice = page.getByRole("region", { name: "Listed rate update", exact: true });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByText("7%", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rate history", exact: true })).toHaveCount(0);
});
