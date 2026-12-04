import { parseCatalogueProduct, type RateCatalogue, type RateCatalogueProduct } from "../lib/rate-monitor";

const UPSTREAM = "https://depositscout.com/api/developer/v1/rates";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_BODY = 512_000;
const ATTRIBUTION = "Rates powered by DepositScout — depositscout.com";

/** Known Drip providers → DepositScout slugs. Fetch only these to bound credits. */
export const MONITORED_PROVIDER_SLUGS = [
  "zopa", "moneyfarm", "moneybox", "chip", "plum", "marcus", "lloyds-bank",
] as const;

type CacheEntry = {
  fetchedAt: number;
  products: RateCatalogueProduct[];
  attribution: string;
  etags: Record<string, string>;
};

let cache: CacheEntry | undefined;

export function depositScoutApiKey(env: NodeJS.ProcessEnv = process.env) {
  const key = env.DRIP_DEPOSITSCOUT_API_KEY?.trim() || env.DS_API_KEY?.trim();
  return key && key.length >= 16 ? key : undefined;
}

export function readRateCatalogue(now = Date.now()): RateCatalogue | undefined {
  if (!cache) return undefined;
  if (now - cache.fetchedAt > MAX_AGE_MS) return undefined;
  return { products: cache.products, checkedAt: new Date(cache.fetchedAt).toISOString(), attribution: cache.attribution };
}

async function readLimitedJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Rate catalogue unavailable.");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BODY) { await reader.cancel(); throw new Error("Rate catalogue unavailable."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

async function fetchProviderPage(slug: string, apiKey: string, etag: string | undefined, fetcher: typeof fetch) {
  const url = `${UPSTREAM}?provider=${encodeURIComponent(slug)}&limit=50&sort=a-z&fields=sourceKey,provider,providerSlug,accountName,accountType,rate,accessKind,lastCheckedAt`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (etag) headers["If-None-Match"] = etag;
  const response = await fetcher(url, {
    headers, credentials: "omit", redirect: "error",
    signal: AbortSignal.timeout(10_000), cache: "no-store",
  });
  if (response.status === 304) return { status: 304 as const, etag };
  if (!response.ok) throw new Error(`DepositScout ${slug} returned HTTP ${response.status}.`);
  const body = await readLimitedJson(response);
  const data = body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)
    ? (body as { data: unknown[] }).data
    : null;
  if (!data) throw new Error("Rate catalogue unavailable.");
  const products = data.map(parseCatalogueProduct).filter((row): row is RateCatalogueProduct => !!row);
  return { status: 200 as const, etag: response.headers.get("etag") ?? undefined, products, attribution: (body as { meta?: { attribution?: string } }).meta?.attribution };
}

/** Refresh the shared catalogue. Never accepts account holdings or identity. */
export async function refreshRateCatalogue(options: {
  apiKey?: string;
  fetcher?: typeof fetch;
  now?: number;
  slugs?: readonly string[];
} = {}): Promise<RateCatalogue> {
  const apiKey = options.apiKey ?? depositScoutApiKey();
  if (!apiKey) throw new Error("DepositScout API key is not configured.");
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now();
  const slugs = options.slugs ?? MONITORED_PROVIDER_SLUGS;
  const previous = cache;
  const products: RateCatalogueProduct[] = [];
  const etags: Record<string, string> = { ...(previous?.etags ?? {}) };
  let attribution = previous?.attribution ?? ATTRIBUTION;
  let anyFresh = false;

  for (const slug of slugs) {
    const page = await fetchProviderPage(slug, apiKey, previous?.etags[slug], fetcher);
    if (page.status === 304) {
      products.push(...(previous?.products.filter(product => product.providerSlug === slug) ?? []));
      continue;
    }
    anyFresh = true;
    products.push(...page.products);
    if (page.etag) etags[slug] = page.etag;
    if (page.attribution?.trim()) attribution = page.attribution.trim().slice(0, 200);
  }

  // Deduplicate by sourceKey while preferring freshly fetched rows.
  const byKey = new Map<string, RateCatalogueProduct>();
  for (const product of products) byKey.set(product.sourceKey, product);
  const next: CacheEntry = {
    fetchedAt: anyFresh || !previous ? now : previous.fetchedAt,
    products: [...byKey.values()],
    attribution: attribution || ATTRIBUTION,
    etags,
  };
  cache = next;
  return { products: next.products, checkedAt: new Date(next.fetchedAt).toISOString(), attribution: next.attribution };
}

/** Test helper: replace or clear the module cache. */
export function setRateCatalogueForTests(entry: CacheEntry | undefined) {
  cache = entry;
}
