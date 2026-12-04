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

  it("returns empty when a pinned key is missing from the catalogue", () => {
    expect(matchCatalogueProducts(account({ monitorSourceKey: "gone" }), [product()])).toEqual([]);
  });

  it("skips credit and non-interest accounts", () => {
    expect(matchCatalogueProducts(account({ productCategory: "credit-card", rateType: "interest" }), [product()])).toEqual([]);
    expect(matchCatalogueProducts(account({ rateType: "dividend", productCategory: "stocks-funds" }), [product()])).toEqual([]);
  });

  it("matches by provider slug or compacted name when display names differ", () => {
    expect(matchCatalogueProducts(account({ provider: "Zopa Bank" }), [product({ provider: "ZopaBank", providerSlug: null })])).toEqual([
      product({ provider: "ZopaBank", providerSlug: null }),
    ]);
    expect(matchCatalogueProducts(account({ provider: "zopa" }), [product()])).toEqual([product()]);
  });

  it("treats missing category as a match and rejects unknown categories", () => {
    expect(matchCatalogueProducts(account({ productCategory: undefined }), [product()])).toEqual([product()]);
    expect(matchCatalogueProducts(account({ productCategory: "other" }), [product()])).toEqual([]);
  });

  it("matches cash ISA aliases including access kind", () => {
    const isa = product({ sourceKey: "isa", accountType: "Cash ISA", accessKind: null, ratePct: 4.1 });
    expect(matchCatalogueProducts(account({ productCategory: "cash-isa" }), [isa])).toEqual([isa]);
    const notice = product({ sourceKey: "notice", accountType: "Saver", accessKind: "notice" });
    expect(matchCatalogueProducts(account({ productCategory: "easy-access" }), [notice])).toEqual([]);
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

  it("describes a higher listed rate as more monthly income", () => {
    const notice = rateMonitorNotice(account({ ratePct: 5 }), [product()], "2026-12-04");
    expect(notice?.monthlyDelta).toBeGreaterThan(0);
    expect(notice?.summary).toContain("more");
  });

  it("uses the equal-monthly wording when the cash delta rounds to zero", () => {
    const tiny = account({ balance: 0.01, ratePct: 6.49 });
    const notice = rateMonitorNotice(tiny, [product({ ratePct: 6.5 })], "2026-12-04");
    expect(notice?.monthlyDelta).toBe(0);
    expect(notice?.summary).toMatch(/listed at 6\.5% AER \(you have 6\.49% saved\)\.$/);
  });

  it("skips unchanged rates, invalid listed rates, and dividend holdings", () => {
    expect(rateMonitorNotice(account({ ratePct: 6.5 }), [product()], "2026-12-04")).toBeNull();
    expect(rateMonitorNotice(account(), [product({ ratePct: 100 })], "2026-12-04")).toBeNull();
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

  it("rejects notices for a different account", () => {
    const notice = rateMonitorNotice(account(), [product()], "2026-12-04")!;
    expect(() => confirmMonitoredRate(account({ id: "other" }), notice, "2026-12-04", "2026-12-04")).toThrow(/does not match/);
  });
});

describe("rateHistoryLabel", () => {
  it("labels monitor, manual, and unknown sources", () => {
    expect(rateHistoryLabel({ from: "2026-01-01", ratePct: 5, source: "monitor" })).toBe("Listed rate");
    expect(rateHistoryLabel({ from: "2026-01-01", ratePct: 5, source: "manual" })).toBe("Entered rate");
    expect(rateHistoryLabel({ from: "2026-01-01", ratePct: 5 })).toBeNull();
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

  it("rejects non-objects and overlong or empty required fields", () => {
    expect(parseCatalogueProduct(null)).toBeNull();
    expect(parseCatalogueProduct("row")).toBeNull();
    expect(parseCatalogueProduct({ sourceKey: "", provider: "Y", accountName: "Z", accountType: "Easy Access", rate: 1 })).toBeNull();
    expect(parseCatalogueProduct({
      sourceKey: "x".repeat(201), provider: "Y", accountName: "Z", accountType: "Easy Access", rate: 1,
    })).toBeNull();
    expect(parseCatalogueProduct({ sourceKey: "x", provider: "Y", accountName: "", accountType: "Easy Access", rate: 1 })).toBeNull();
    expect(parseCatalogueProduct({ sourceKey: "x", provider: "Y", accountName: "Z", accountType: "Easy Access", rate: -1 })).toBeNull();
  });

  it("normalises optional access, slug, and last-checked fields", () => {
    expect(parseCatalogueProduct({
      sourceKey: "demo", provider: "Demo", accountName: "Saver", accountType: "Fixed",
      rate: 3, accessKind: "weird", providerSlug: "  ", lastCheckedAt: "  ",
    })).toMatchObject({ accessKind: null, providerSlug: null, lastCheckedAt: null });
    expect(parseCatalogueProduct({
      sourceKey: "demo", provider: "Demo", accountName: "Saver", accountType: "Fixed",
      rate: 3, accessKind: "fixed", providerSlug: " demo-bank ", lastCheckedAt: " 2026-01-01 ",
    })).toMatchObject({ accessKind: "fixed", providerSlug: "demo-bank", lastCheckedAt: "2026-01-01" });
  });
});
