import type { Account, ProductCategory, RatePeriod } from "./types";
import { accountMonthlyIncome, applyRateChange, gbp, round2 } from "./maths";
import { displayProvider } from "./products";
import { isCreditAccount } from "./credit-card";

/** Public catalogue row after server validation. No personal fields. */
export type RateCatalogueProduct = {
  sourceKey: string;
  provider: string;
  providerSlug: string | null;
  accountName: string;
  accountType: string;
  ratePct: number;
  accessKind: "easy" | "notice" | "fixed" | null;
  lastCheckedAt: string | null;
};

export type RateCatalogue = {
  products: RateCatalogueProduct[];
  checkedAt: string;
  attribution: string;
};

export type RateMonitorNotice = {
  accountId: string;
  sourceKey: string;
  provider: string;
  accountName: string;
  savedRatePct: number;
  listedRatePct: number;
  lastCheckedAt: string | null;
  /** Factual comparison only — never a product recommendation. */
  summary: string;
  monthlyDelta: number;
};

const TYPE_BY_CATEGORY: Partial<Record<ProductCategory, string[]>> = {
  "easy-access": ["easy access", "easy-access"],
  "cash-isa": ["cash isa", "cash-isa"],
  "cash-lisa": ["lifetime isa", "lifetime-isa", "cash lifetime isa", "lisa"],
  "regular-saver": ["regular saver", "regular-saver"],
  "current-account": ["current account", "current-account"],
};

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ");
}

function providerMatches(accountProvider: string, product: RateCatalogueProduct) {
  const want = normalize(displayProvider(accountProvider));
  const names = [product.provider, product.providerSlug ?? ""].map(normalize).filter(Boolean);
  return names.some(name => name === want || name.replace(/\s/g, "") === want.replace(/\s/g, ""));
}

function categoryMatches(account: Pick<Account, "productCategory">, product: RateCatalogueProduct) {
  if (!account.productCategory) return true;
  const aliases = TYPE_BY_CATEGORY[account.productCategory];
  if (!aliases) return false;
  const type = normalize(product.accountType);
  const access = product.accessKind ? normalize(product.accessKind) : "";
  return aliases.some(alias => type.includes(alias) || access === alias.replace(/ /g, ""));
}

/** Match catalogue rows locally. Never send holdings upstream. */
export function matchCatalogueProducts(account: Pick<Account, "id" | "provider" | "productCategory" | "rateType" | "monitorSourceKey">, catalogue: RateCatalogueProduct[]) {
  if (account.rateType !== "interest" || isCreditAccount(account as Account)) return [];
  if (account.monitorSourceKey) {
    const pinned = catalogue.find(product => product.sourceKey === account.monitorSourceKey);
    if (!pinned) return [];
    // Drop stale pins after provider/category edits — never reuse another product's listed rate.
    if (providerMatches(account.provider, pinned) && categoryMatches(account, pinned)) return [pinned];
  }
  return catalogue.filter(product => providerMatches(account.provider, product) && categoryMatches(account, product));
}

export function rateMonitorNotice(account: Account, catalogue: RateCatalogueProduct[], today: string): RateMonitorNotice | null {
  if (account.rateType !== "interest" || isCreditAccount(account)) return null;
  const matches = matchCatalogueProducts(account, catalogue);
  // Ambiguous matches stay silent — guessing a product would be advice-adjacent.
  if (matches.length !== 1) return null;
  const product = matches[0]!;
  const listed = product.ratePct;
  if (!(listed >= 0 && listed < 100)) return null;
  if (Math.abs(listed - account.ratePct) < 0.005) return null;
  const savedMonthly = accountMonthlyIncome(account, today);
  const listedMonthly = accountMonthlyIncome({ ...account, ratePct: listed }, today);
  const monthlyDelta = round2(listedMonthly - savedMonthly);
  const direction = monthlyDelta < 0 ? "less" : "more";
  const amount = gbp(Math.abs(monthlyDelta));
  const provider = displayProvider(account.provider);
  const summary = monthlyDelta === 0
    ? `${provider} ${product.accountName} is listed at ${listed}% AER (you have ${account.ratePct}% saved).`
    : `${provider} ${product.accountName} is listed at ${listed}% AER (you have ${account.ratePct}% saved), about ${amount} a month ${direction} at your current balance.`;
  return {
    accountId: account.id,
    sourceKey: product.sourceKey,
    provider: product.provider,
    accountName: product.accountName,
    savedRatePct: account.ratePct,
    listedRatePct: listed,
    lastCheckedAt: product.lastCheckedAt,
    summary,
    monthlyDelta,
  };
}

/** User-confirmed application of a listed rate. Records source: monitor. */
export function confirmMonitoredRate(account: Account, notice: RateMonitorNotice, date: string, today: string): Account {
  if (notice.accountId !== account.id) throw new Error("Rate notice does not match this account.");
  const next = applyRateChange(account, notice.listedRatePct, date, today, "monitor");
  return {
    ...next,
    monitorSourceKey: notice.sourceKey,
    rateReviewedAt: today,
  };
}

export function rateHistoryLabel(period: RatePeriod) {
  if (period.source === "monitor") return "Listed rate";
  return period.source === "manual" ? "Entered rate" : null;
}

/** Parse a DepositScout product object into a validated catalogue row. */
export function parseCatalogueProduct(value: unknown): RateCatalogueProduct | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const sourceKey = typeof row.sourceKey === "string" ? row.sourceKey.trim() : "";
  const provider = typeof row.provider === "string" ? row.provider.trim() : "";
  const accountName = typeof row.accountName === "string" ? row.accountName.trim() : "";
  const accountType = typeof row.accountType === "string" ? row.accountType.trim() : "";
  const rate = typeof row.rate === "string" || typeof row.rate === "number" ? Number(row.rate) : NaN;
  if (!sourceKey || sourceKey.length > 200 || !provider || provider.length > 100) return null;
  if (!accountName || accountName.length > 200 || !accountType || accountType.length > 100) return null;
  if (!(rate >= 0 && rate < 100) || !Number.isFinite(rate)) return null;
  const accessKind = row.accessKind === "easy" || row.accessKind === "notice" || row.accessKind === "fixed" ? row.accessKind : null;
  const providerSlug = typeof row.providerSlug === "string" && row.providerSlug.trim() ? row.providerSlug.trim().slice(0, 100) : null;
  const lastCheckedAt = typeof row.lastCheckedAt === "string" && row.lastCheckedAt.trim() ? row.lastCheckedAt.trim().slice(0, 40) : null;
  return { sourceKey, provider, providerSlug, accountName, accountType, ratePct: round2(rate), accessKind, lastCheckedAt };
}
