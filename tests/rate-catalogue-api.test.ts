import { afterEach, describe, expect, it } from "vitest";
import { GET as catalogue } from "../app/api/rates/catalogue/route";
import { GET as refresh } from "../app/api/rates/refresh/route";
import { setRateCatalogueForTests } from "../server/deposit-scout";

afterEach(() => { setRateCatalogueForTests(undefined); delete process.env.DRIP_DEPOSITSCOUT_API_KEY; delete process.env.CRON_SECRET; });

describe("rate catalogue API", () => {
  it("returns a cached public catalogue without personal fields", async () => {
    setRateCatalogueForTests({
      fetchedAt: Date.now(),
      products: [{
        sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa", accountName: "Smart Saver",
        accountType: "Easy Access", ratePct: 6.5, accessKind: "easy", lastCheckedAt: null,
      }],
      attribution: "Rates powered by DepositScout — depositscout.com",
      etags: {},
    });
    const response = await catalogue(new Request("https://drip.example/api/rates/catalogue"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.products[0]).toMatchObject({ provider: "Zopa", ratePct: 6.5 });
    expect(JSON.stringify(body)).not.toMatch(/balance|gamertag|holding/i);
  });

  it("fails closed when no catalogue and no API key", async () => {
    const response = await catalogue(new Request("https://drip.example/api/rates/catalogue"));
    expect(response.status).toBe(503);
  });

  it("authorizes refresh with the cron secret only", async () => {
    process.env.CRON_SECRET = "cron-secret-value-123456";
    expect((await refresh(new Request("https://drip.example/api/rates/refresh"))).status).toBe(401);
    expect((await refresh(new Request("https://drip.example/api/rates/refresh", {
      headers: { authorization: "Bearer wrong" },
    }))).status).toBe(401);
  });
});
