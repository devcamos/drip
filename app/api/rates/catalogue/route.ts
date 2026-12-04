import { depositScoutApiKey, readRateCatalogue, refreshRateCatalogue } from "@/server/deposit-scout";
import { withApiIncidents } from "@/server/incidents";

/** Public shared savings-rate catalogue. Never includes account holdings. */
export const GET = withApiIncidents(async (_request: Request) => {
  const headers = { "Cache-Control": "public, max-age=300, s-maxage=3600" };
  const cached = readRateCatalogue();
  if (cached) return Response.json(cached, { headers });
  if (!depositScoutApiKey()) {
    return Response.json({ error: "Listed savings rates are unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const catalogue = await refreshRateCatalogue();
    return Response.json(catalogue, { headers });
  } catch (error) {
    console.error("Drip rate catalogue unavailable.", { provider: "DepositScout", error: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "Listed savings rates are unavailable. Try again shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
});
