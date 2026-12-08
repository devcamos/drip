import { timingSafeEqual } from "node:crypto";
import { refreshRateCatalogue } from "@/server/deposit-scout";
import { withApiIncidents } from "@/server/incidents";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(header);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

/** Cron-only catalogue refresh. Does not accept holdings or identity. */
export const GET = withApiIncidents(async (request: Request) => {
  if (!authorized(request)) return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const catalogue = await refreshRateCatalogue();
    return Response.json({ ok: true, count: catalogue.products.length, checkedAt: catalogue.checkedAt }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Drip rate catalogue refresh failed.", { provider: "DepositScout", error: error instanceof Error ? error.name : "unknown" });
    return Response.json({ error: "Could not refresh listed savings rates." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
});
