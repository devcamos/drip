import { afterEach, describe, expect, it, vi } from "vitest";
import { depositScoutApiKey, readRateCatalogue, refreshRateCatalogue, setRateCatalogueForTests } from "../server/deposit-scout";

afterEach(() => { setRateCatalogueForTests(undefined); vi.unstubAllGlobals(); });

describe("depositScoutApiKey", () => {
  it("requires a configured key", () => {
    expect(depositScoutApiKey({ ...process.env, DRIP_DEPOSITSCOUT_API_KEY: "", DS_API_KEY: "" })).toBeUndefined();
    expect(depositScoutApiKey({ ...process.env, DRIP_DEPOSITSCOUT_API_KEY: "ds_live_test_key_123" })).toBe("ds_live_test_key_123");
  });
});

describe("refreshRateCatalogue", () => {
  it("fetches only monitored provider pages and never forwards holdings", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain("provider=");
      expect(url).not.toMatch(/gamertag|balance|holding|accountId/i);
      return Response.json({
        data: [{
          sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa",
          accountName: "Smart Saver", accountType: "Easy Access", rate: "6.50", accessKind: "easy",
          lastCheckedAt: "2026-12-01T09:00:00.000Z",
        }],
        meta: { attribution: "Rates powered by DepositScout — depositscout.com", creditsCharged: 1 },
      }, { headers: { ETag: "W/\"zopa-1\"" } });
    });
    const catalogue = await refreshRateCatalogue({
      apiKey: "ds_live_test_key_123",
      fetcher: fetcher as unknown as typeof fetch,
      slugs: ["zopa"],
      now: Date.parse("2026-12-04T12:00:00Z"),
    });
    expect(catalogue.products).toHaveLength(1);
    expect(catalogue.attribution).toContain("DepositScout");
    expect(readRateCatalogue(Date.parse("2026-12-04T18:00:00Z"))?.products[0]?.ratePct).toBe(6.5);
  });

  it("reuses ETag hits without charging a fresh body", async () => {
    setRateCatalogueForTests({
      fetchedAt: Date.parse("2026-12-04T08:00:00Z"),
      products: [{
        sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa", accountName: "Smart Saver",
        accountType: "Easy Access", ratePct: 6.5, accessKind: "easy", lastCheckedAt: null,
      }],
      attribution: "Rates powered by DepositScout — depositscout.com",
      etags: { zopa: "W/\"zopa-1\"" },
    });
    const fetcher = vi.fn(async () => new Response(null, { status: 304 }));
    const catalogue = await refreshRateCatalogue({
      apiKey: "ds_live_test_key_123",
      fetcher: fetcher as unknown as typeof fetch,
      slugs: ["zopa"],
      now: Date.parse("2026-12-04T12:00:00Z"),
    });
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining("provider=zopa"),
      expect.objectContaining({ headers: expect.objectContaining({ "If-None-Match": "W/\"zopa-1\"" }) }),
    );
    expect(catalogue.products).toHaveLength(1);
    expect(catalogue.checkedAt).toBe("2026-12-04T12:00:00.000Z");
    // All-304 success still renews freshness so the cache does not expire on the old stamp.
    expect(readRateCatalogue(Date.parse("2026-12-05T11:00:00Z"))?.products).toHaveLength(1);
  });
});
