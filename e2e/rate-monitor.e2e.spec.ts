import { test, expect, type Page } from "@playwright/test";
import { legacyAccount } from "./legacy-account-helpers";
import type { Account } from "../lib/types";

/** Seeded with an older createdAt so confirming today's listed rate appends history instead of replacing the only period. */
const zopa: Account = {
  id: "zopa-monitor",
  provider: "Zopa",
  label: "",
  balance: 3000,
  ratePct: 7,
  rateType: "interest",
  productCategory: "easy-access",
  frequency: "monthly",
  nextPayoutDate: "2027-01-01",
  colour: "#2b2d86",
  payouts: [],
  events: [],
  createdAt: "2026-01-01",
  rateHistory: [{ from: "2026-01-01", ratePct: 7 }],
};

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

async function openZopaDetail(page: Page, handle: string, ratePct = 4.1) {
  await seedListedCatalogue(page, ratePct);
  await legacyAccount(page, handle, [zopa]);
  await page.getByRole("region", { name: "Account cards", exact: true }).getByRole("button", { name: /Zopa/ }).click();
}

test("listed rate notice confirms into rate history with DepositScout attribution", async ({ page }) => {
  await openZopaDetail(page, "ratemonitor");
  const notice = page.getByRole("region", { name: "Listed rate update", exact: true });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("listed at 4.1% AER");
  await expect(notice).toContainText("Rates powered by DepositScout");
  await notice.getByRole("button", { name: "Confirm listed rate", exact: true }).click();
  const history = page.getByRole("heading", { name: "Rate history", exact: true }).locator("xpath=..");
  await expect(page.getByRole("heading", { name: "Rate history", exact: true })).toBeVisible();
  await expect(history.getByText("Listed rate")).toBeVisible();
  await expect(history.getByText("4.1%", { exact: true })).toBeVisible();
});

test("listed rate notice can be dismissed without changing the saved rate", async ({ page }) => {
  await openZopaDetail(page, "ratedismiss", 5);
  const notice = page.getByRole("region", { name: "Listed rate update", exact: true });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByText("7%", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rate history", exact: true })).toHaveCount(0);
});
