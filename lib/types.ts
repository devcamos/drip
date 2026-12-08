import type { Identity } from "./identity";
export interface CloudState { userId: string; key: CryptoKey; version: number; dirty: boolean; lastSyncAt: string | null; identityId: string; generation: string; revision: number }
export type Frequency = "daily" | "monthly" | "quarterly" | "annually";
export type RateType = "interest" | "dividend";
export type ProductCategory = "cash-isa" | "cash-lisa" | "easy-access" | "regular-saver" | "current-account" | "stocks-funds" | "credit-card" | "other";
export type TaxWrapper = "none" | "cash-isa" | "lifetime-isa" | "stocks-shares-isa";
export type IncomeType = RateType | "bonus";
export interface PendingBonus { amount: number; expectedDate: string }

export interface Payout { id?: string; date: string; amount: number; kind: "expected" | "actual"; incomeType?: IncomeType }

export interface BalanceEvent { id?: string; type: "topup" | "withdraw" | "set" | "interest"; date: string; amount: number }
export type RateSource = "manual" | "monitor";
export interface RatePeriod { from: string; ratePct: number; source?: RateSource } // rate in force from this date
export interface StockInvestment {
  shares: number;
  averagePriceGBP: number; // provider's GBP cost per share; independent of market value
  originalPrice?: { currency: "USD" | "EUR"; averagePrice: number }; // display only; no live FX
}

/** Statement figures only. A planned payment never changes the recorded debt. */
export interface CreditCardTerms { apr: number; minimumPayment: number; plannedPayment?: number; statementPaid?: true }
/** An explicitly applied estimate retains the provider balance used for income. */
export interface MarketValuation {
  priceUSD: number;
  fxRate: number;
  fxDate: string;
  appliedAt: string;
  recordedBalance: number;
}

export interface Account {
  id: string;
  archivedAt?: string; // retained history, excluded from active balances and predictions
  positionReviewRequired?: true; // cash movement is not an inferred buy/sell transaction
  balanceReviewedAt?: string; // YYYY-MM-DD; user-confirmed against their provider
  rateReviewedAt?: string; // YYYY-MM-DD; user-confirmed against their provider
  paymentDateReviewedAt?: string; // YYYY-MM-DD; user-confirmed against their provider
  provider: string;      // e.g. "Zopa"
  label: string;         // device nickname: excluded from cloud sync; explicit file exports retain it
  holdingName?: string; // stock/fund identity: portable with the encrypted financial record
  investment?: StockInvestment; // optional on dividend holdings; older records remain valid
  creditCard?: CreditCardTerms; // required only for productCategory credit-card; balance is positive amount owed
  marketValuation?: MarketValuation; // optional persisted market estimate; never changes recorded income assumptions
  balance: number;       // GBP
  ratePct: number;       // annual %, e.g. 7
  rateType: RateType;
  productCategory?: ProductCategory; // absent on older accounts; never infer ISA status from a provider
  taxWrapper?: TaxWrapper;
  reinvestIncome?: boolean; // forecast assumption only; recorded income never changes the saved balance
  bonus?: PendingBonus;
  frequency: Frequency;
  nextPayoutDate: string; // YYYY-MM-DD
  colour: string;
  payouts: Payout[];
  events?: BalanceEvent[]; // top-ups, withdrawals and manual balance updates
  accruedThrough?: string; // legacy estimate history only; estimates no longer change balances
  rateHistory?: RatePeriod[]; // sorted by from; ratePct mirrors the rate in force today
  monitorSourceKey?: string; // optional DepositScout product id pinned after a confirmed match
  createdAt: string;
}

/** Month-end total balance snapshot, keyed by YYYY-MM. */
export interface Snapshot { month: string; totalBalance: number; monthlyIncome: number; deposits?: number; withdrawals?: number; rebuilt?: true } // rebuilt: derived for display, never saved

export interface LockSettings { credentialId: string | null; enabledAt: string | null }
export interface AppData { version: 1; accounts: Account[]; snapshots: Snapshot[]; lastBackupAt: string | null; projection?: { monthlyDeposit: number; years: number }; lock?: LockSettings; identity?: Identity }
