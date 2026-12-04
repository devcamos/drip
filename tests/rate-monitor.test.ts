import { describe, expect, it } from "vitest";
import {
  confirmMonitoredRate, matchCatalogueProducts, parseCatalogueProduct,
  rateHistoryLabel, rateMonitorNotice, type RateCatalogueProduct,
} from "../lib/rate-monitor";
import type { Account } from "../lib/types";

const product = (extra: Partial<RateCatalogueProduct> = {}): RateCatalogueProduct => ({
  sourceKey: "zopa-easy-access",
  provider: "Zopa",
  providerSlug: "zopa",
  accountName: "Smart Saver",
  accountType: "Easy Access",
  ratePct: 6.5,
  accessKind: "easy",
  lastCheckedAt: "2026-12-01T09:00:00.000Z",
  ...extra,
});

const account = (extra: Partial<Account> = {}): Account => ({
  id: "a1", provider: "Zopa", label: "", balance: 3000, ratePct: 7, rateType: "interest",
  productCategory: "easy-access", frequency: "monthly", nextPayoutDate: "2027-01-01",
  colour: "#000", payouts: [], createdAt: "2026-01-01", rateHistory: [{ from: "2026-01-01", ratePct: 7 }],
  ...extra,
});

describe("rate monitor matching", () => {
  it("matches a single provider and category product", () => {
    expect(matchCatalogueProducts(account(), [product(), product({ sourceKey: "chip", provider: "Chip", providerSlug: "chip" })])).toEqual([product()]);
  });

  it("uses a pinned monitorSourceKey when present", () => {
    const pinned = product({ sourceKey: "zopa-notice", accountName: "Notice", accountType: "Notice", accessKind: "notice", ratePct: 5 });
    expect(matchCatalogueProducts(account({ monitorSourceKey: "zopa-notice" }), [product(), pinned])).toEqual([pinned]);
  });

  it("stays silent when multiple products match", () => {
    const second = product({ sourceKey: "zopa-2", accountName: "Other Saver" });
    expect(rateMonitorNotice(account(), [product(), second], "2026-12-04")).toBeNull();
  });

  it("builds a factual monthly comparison without recommending a switch", () => {
    const notice = rateMonitorNotice(account(), [product()], "2026-12-04");
    expect(notice?.listedRatePct).toBe(6.5);
    expect(notice?.summary).toContain("listed at 6.5% AER");
    expect(notice?.summary).toContain("about");
    expect(notice?.summary.toLowerCase()).not.toMatch(/should|recommend|switch to|better/);
  });

  it("skips unchanged rates and dividend holdings", () => {
    expect(rateMonitorNotice(account({ ratePct: 6.5 }), [product()], "2026-12-04")).toBeNull();
    expect(rateMonitorNotice(account({ rateType: "dividend", productCategory: "stocks-funds" }), [product()], "2026-12-04")).toBeNull();
  });
});

describe("confirmMonitoredRate", () => {
  it("records source monitor and pins the product key", () => {
    const notice = rateMonitorNotice(account(), [product()], "2026-12-04")!;
    const next = confirmMonitoredRate(account(), notice, "2026-12-04", "2026-12-04");
    expect(next.ratePct).toBe(6.5);
    expect(next.monitorSourceKey).toBe("zopa-easy-access");
    expect(next.rateHistory?.at(-1)).toMatchObject({ from: "2026-12-04", ratePct: 6.5, source: "monitor" });
    expect(rateHistoryLabel(next.rateHistory!.at(-1)!)).toBe("Listed rate");
  });
});

describe("parseCatalogueProduct", () => {
  it("accepts DepositScout rows and rejects malformed rates", () => {
    expect(parseCatalogueProduct({
      sourceKey: "demo", provider: "Demo", accountName: "Saver", accountType: "Easy Access",
      rate: "4.20", accessKind: "easy", providerSlug: "demo", lastCheckedAt: "2026-01-01T00:00:00.000Z",
    })).toMatchObject({ ratePct: 4.2, sourceKey: "demo" });
    expect(parseCatalogueProduct({ sourceKey: "x", provider: "Y", accountName: "Z", accountType: "Easy Access", rate: "nope" })).toBeNull();
  });
});
