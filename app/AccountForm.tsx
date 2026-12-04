"use client";
import { useRef, useState } from "react";
import type { Account, Frequency, ProductCategory, RateType, TaxWrapper } from "@/lib/types";
import { PRODUCTS, PROVIDERS, TRADING_212_HOLDINGS, displayProvider, validDate } from "@/lib/products";
import { ACCOUNT_COLOURS, accountCardStyle, normaliseColour } from "@/lib/account-colour";
import * as M from "@/lib/maths";
import { investmentInputs, parseInvestment } from "@/lib/stock-investment";
import { StockInvestmentFields } from "./StockInvestment";
import { useUnsavedDraft } from "./useDraftGuard";
const today = () => M.localToday();
const payoutMonths: Record<Frequency, number> = { daily: 0, monthly: 1, quarterly: 3, annually: 12 };
const colourChoices = ACCOUNT_COLOURS;
function customProviderName(provider?: string) {
  if (!provider || Object.hasOwn(PROVIDERS, provider)) return "";
  return provider;
}
type FormInputs = { balance: string; rate: string; frequency: Frequency; next: string; provider: string; rateFrom?: string; bonus?: { amount: string; date: string } };
function validForm(input: FormInputs) {
  const balance = Number(input.balance), rate = Number(input.rate);
  if (!Number.isFinite(balance) || balance < 0 || !input.balance.trim()) return false;
  if (!Number.isFinite(rate) || rate < 0 || rate >= 100 || !input.rate.trim()) return false;
  if (!input.provider.trim() || (input.frequency !== "daily" && !validDate(input.next))) return false;
  if (input.rateFrom !== undefined && !validDate(input.rateFrom)) return false;
  return !input.bonus || (Number.isFinite(Number(input.bonus.amount)) && M.round2(Number(input.bonus.amount)) > 0 && validDate(input.bonus.date));
}

function isCustomHolding(holding?: string) {
  return !!holding && !(TRADING_212_HOLDINGS as readonly string[]).includes(holding);
}
function isOtherProvider(provider: string, existing?: Account) {
  return provider === "Other" || (!!existing && !(existing.provider in PROVIDERS) && provider === existing.provider);
}
function initialValues(existing?: Account, category?: ProductCategory) {
  const fallbackProduct = existing ? "other" : "easy-access";
  const product = existing?.productCategory ?? category ?? fallbackProduct;
  const provider = existing?.provider ?? (product === "stocks-funds" ? "Trading212" : "Zopa");
  const defaults = PRODUCTS[product];
  return { product, provider, colour: normaliseColour(existing ? existing.colour : PROVIDERS[provider]),
    balance: existing ? String(existing.balance) : "", rate: existing ? String(existing.ratePct) : "",
    bonusAmount: existing?.bonus ? String(existing.bonus.amount) : "",
    reinvest: existing?.reinvestIncome ?? (existing ? existing.rateType !== "dividend" : defaults.reinvestIncome) };
}
function validHoldingName(category: ProductCategory, provider: string, custom: boolean, holding: string) {
  if (category !== "stocks-funds") return true;
  if (holding.length > 100) return false;
  return provider !== "Trading212" || !custom || !!holding.trim();
}

export function AccountForm({ existing, onSave, onCancel, initialCategory }: Readonly<{ existing?: Account; initialCategory?: ProductCategory; onSave: (a: Account) => void | Promise<boolean>; onCancel: () => void }>) {
  const initial = initialValues(existing, initialCategory);
  const initialProduct = initial.product;
  const initialProvider = initial.provider;
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [id] = useState(() => existing?.id ?? crypto.randomUUID());
  const [provider, setProvider] = useState(initialProvider);
  const [custom, setCustom] = useState(customProviderName(existing?.provider));
  const [category, setCategory] = useState<ProductCategory>(initialProduct);
  const [wrapper, setWrapper] = useState<TaxWrapper>(existing?.taxWrapper ?? PRODUCTS[initialProduct].taxWrapper);
  const [label, setLabel] = useState(existing?.label ?? "");
  const [holding, setHolding] = useState(existing?.holdingName ?? "");
  const [customHolding, setCustomHolding] = useState(isCustomHolding(existing?.holdingName));
  const [colour, setColour] = useState(initial.colour);
  const [colourChosen, setColourChosen] = useState(!!existing);
  const [balance, setBalance] = useState(initial.balance);
  const [rate, setRate] = useState(initial.rate);
  const [rateType, setRateType] = useState<RateType>(existing?.rateType ?? PRODUCTS[initialProduct].rateType);
  const [investmentFields, setInvestmentFields] = useState(() => investmentInputs(existing?.investment));
  const investment = rateType === "dividend" ? parseInvestment(investmentFields) : undefined;
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? PRODUCTS[initialProduct].frequency);
  const [reinvest, setReinvest] = useState(initial.reinvest);
  const [next, setNext] = useState(existing?.nextPayoutDate ?? M.addMonths(today(), payoutMonths[PRODUCTS[initialProduct].frequency]));
  const [rateFrom, setRateFrom] = useState(today());
  const [hasBonus, setHasBonus] = useState(!!existing?.bonus);
  const [bonusAmount, setBonusAmount] = useState(initial.bonusAmount);
  const [bonusDate, setBonusDate] = useState(existing?.bonus?.expectedDate ?? "");
  const [positionConfirmed, setPositionConfirmed] = useState(false);
  const [pastDates] = useState(() => M.pastMonthEnds(today()));
  const [pastBalances, setPastBalances] = useState<string[]>(() => pastDates.map(() => ""));
  useUnsavedDraft({ provider, custom, category, wrapper, label, holding, customHolding, colour, balance, rate, rateType, investmentFields, frequency, reinvest, next, rateFrom, hasBonus, bonusAmount, bonusDate, positionConfirmed, pastBalances });
  const past = existing ? [] : M.parsePastBalances(pastBalances, pastDates);
  const isOther = isOtherProvider(provider, existing);
  const b = Number(balance), r = Number(rate);
  const rateChanged = !!existing && r !== existing.ratePct;
  const name = isOther ? custom.trim() : provider;
  const validHolding = validHoldingName(category, provider, customHolding, holding);
  const valid = past !== null && (!existing?.positionReviewRequired || positionConfirmed) && investment !== null && validHolding && validForm({ balance, rate, frequency, next, provider: name, rateFrom: rateChanged ? rateFrom : undefined, bonus: hasBonus ? { amount: bonusAmount, date: bonusDate } : undefined });
  const retainsMarketBasis = !!existing?.marketValuation && M.round2(b) === existing.balance && holding.trim() === existing.holdingName && investment?.shares === existing.investment?.shares && rateType === "dividend";
  const chooseCategory = (value: ProductCategory) => {
    const defaults = PRODUCTS[value]; setCategory(value); setWrapper(defaults.taxWrapper); setRateType(defaults.rateType);
    setFrequency(defaults.frequency); setReinvest(defaults.reinvestIncome);
    setNext(M.addMonths(today(), payoutMonths[defaults.frequency]));
  };
  return <>
    <h1>{existing ? "Edit account" : "Add account"}</h1>
    <form onSubmit={async event => {
      event.preventDefault(); if (!valid || submitting.current) return;
      const createdAt = existing?.createdAt ?? new Date().toISOString();
      const reviewedOn = today();
      const base: Account = { ...existing, id, provider: name, label: label.trim(), holdingName: category === "stocks-funds" ? holding.trim() || undefined : undefined, investment: investment ?? undefined, balance: M.round2(b), ratePct: existing?.ratePct ?? r, rateType,
        productCategory: category, taxWrapper: wrapper, reinvestIncome: reinvest, frequency, nextPayoutDate: frequency === "daily" ? today() : next,
        balanceReviewedAt: !existing || M.round2(b) !== existing.balance ? reviewedOn : existing.balanceReviewedAt,
        rateReviewedAt: !existing || r !== existing.ratePct || rateType !== existing.rateType ? reviewedOn : existing.rateReviewedAt,
        paymentDateReviewedAt: frequency !== "daily" && (!existing || frequency !== existing.frequency || next !== existing.nextPayoutDate) ? reviewedOn : existing?.paymentDateReviewedAt,
        // Provider/category edits must drop a DepositScout pin so listed rates cannot cross products.
        monitorSourceKey: existing?.monitorSourceKey && name === existing.provider && category === existing.productCategory ? existing.monitorSourceKey : undefined,
        bonus: hasBonus ? { amount: M.round2(Number(bonusAmount)), expectedDate: bonusDate } : undefined,
        colour, payouts: existing?.payouts ?? [], events: existing?.events ?? [], createdAt,
        rateHistory: existing?.rateHistory ?? [{ from: createdAt.slice(0, 10), ratePct: r }] };
      // A different holding or share quantity cannot retain a price estimate
      // calculated for the previous holding. The entered value becomes the
      // recorded provider balance and the new income baseline.
      if (base.marketValuation && (rateType !== "dividend" || base.holdingName !== existing?.holdingName || base.investment?.shares !== existing?.investment?.shares)) delete base.marketValuation;
      delete base.positionReviewRequired;
      const changed = rateChanged ? M.applyRateChange(base, r, rateFrom, today()) : base;
      const account = existing || !past ? changed : M.withPastBalances(changed, past, today());
      submitting.current = true; setBusy(true); setError("");
      try { if (await onSave(existing && M.round2(b) !== existing.balance ? M.applySetBalance({ ...account, balance: existing.balance }, b, today()) : account) === false) setError("Could not save this account. Your entry is kept. Check the message above before retrying."); }
      catch { setError("Could not save this account. Keep Drip open and retry."); }
      finally { submitting.current = false; setBusy(false); }
    }}>
      <label htmlFor="account-category">Product category</label>
      <select disabled={busy} id="account-category" value={category} onChange={e => chooseCategory(e.target.value as ProductCategory)}>{Object.entries(PRODUCTS).filter(([value]) => value !== "credit-card").map(([value, product]) => <option value={value} key={value}>{product.label}</option>)}</select>
      <p className="muted">Sets calculation defaults for any provider. You can change the payment schedule below.</p>
      <label htmlFor="account-provider">Provider</label>
      <select disabled={busy} id="account-provider" value={isOther ? "Other" : provider} onChange={e => { setProvider(e.target.value); setCustomHolding(!!holding && !(TRADING_212_HOLDINGS as readonly string[]).includes(holding)); if (!colourChosen) setColour(normaliseColour(PROVIDERS[e.target.value])); }}>{Object.keys(PROVIDERS).map(p => <option key={p} value={p}>{displayProvider(p)}</option>)}</select>
      {isOther && <><label htmlFor="custom-provider">Provider name</label><input disabled={busy} id="custom-provider" value={custom} onChange={e => setCustom(e.target.value)} /></>}
      {category === "stocks-funds" && <>
        {provider === "Trading212" && <><label htmlFor="account-holding">Stock / fund</label><select disabled={busy} id="account-holding" value={customHolding ? "custom" : holding} onChange={e => { const custom = e.target.value === "custom"; setCustomHolding(custom); setHolding(custom ? "" : e.target.value); }}>
          <option value="">Whole account / no individual holding</option>
          {TRADING_212_HOLDINGS.map(stock => <option key={stock}>{stock}</option>)}
          <option value="custom">Other stock or fund</option>
        </select></>}
        {(provider !== "Trading212" || customHolding) && <><label htmlFor="holding-name">Stock / fund name{provider !== "Trading212" ? " (optional)" : ""}</label><input disabled={busy} id="holding-name" value={holding} maxLength={100} onChange={e => { setHolding(e.target.value); if (provider !== "Trading212") setCustomHolding(!!e.target.value && !(TRADING_212_HOLDINGS as readonly string[]).includes(e.target.value)); }} /></>}
        <p className="muted">These are examples, not recommendations or guarantees. Choose a holding or track the whole account, then enter your own figures below.</p>
      </>}
      {category === "stocks-funds" && <label className="check-label"><input disabled={busy} type="checkbox" checked={wrapper === "stocks-shares-isa"} onChange={e => setWrapper(e.target.checked ? "stocks-shares-isa" : "none")} />Held in a Stocks &amp; Shares ISA</label>}
      <label htmlFor="account-nickname">Nickname (optional, never synced to cloud)</label><input disabled={busy} id="account-nickname" aria-label="Nickname" value={label} maxLength={40} onChange={e => setLabel(e.target.value)} placeholder="e.g. Rainy day pot" />
      <fieldset className="account-colours"><legend>Account colour</legend>
        <div className="colour-choices">{Object.entries(colourChoices).map(([name, value]) => <button disabled={busy} key={name} type="button" className="colour-swatch" aria-label={`${name} account colour`} aria-pressed={colour === value} title={name} style={{ backgroundColor: value }} onClick={() => { setColour(value); setColourChosen(true); }} />)}</div>
        <div className="colour-custom"><label htmlFor="account-colour">Custom account colour</label><input disabled={busy} id="account-colour" type="color" value={colour} onChange={e => { setColour(e.target.value); setColourChosen(true); }} /><button disabled={busy} type="button" className="btn ghost small" onClick={() => { setColour(normaliseColour(PROVIDERS[name] ?? PROVIDERS.Other)); setColourChosen(false); }}>Use default colour</button></div>
        <div className="card colour-preview" style={accountCardStyle(colour)} aria-label="Account card preview"><span className="prov">{displayProvider(name) || "Your account"}</span><div className="meta">{category === "stocks-funds" && holding.trim() ? holding.trim() : PRODUCTS[category].label}</div></div>
      </fieldset>
      <div className="grid">
        <div><label htmlFor="account-balance">{rateType === "dividend" ? "Current investment value £" : "Balance £"}</label><input disabled={busy} id="account-balance" inputMode="decimal" aria-label="Balance" value={balance} onChange={e => setBalance(e.target.value)} placeholder="3000" /></div>
        <div><label htmlFor="account-rate">{rateType === "dividend" ? "Expected dividend yield % a year" : "Standard interest rate % a year"}</label><input disabled={busy} id="account-rate" inputMode="decimal" aria-label="Rate" value={rate} onChange={e => setRate(e.target.value)} placeholder="7" /></div>
        {category === "other" && <div><label htmlFor="account-type">Income type</label><select disabled={busy} id="account-type" aria-label="Type" value={rateType} onChange={e => { const value = e.target.value as RateType; setRateType(value); setReinvest(value === "interest"); }}><option value="interest">Interest</option><option value="dividend">Dividend</option></select></div>}
        <div><label htmlFor="account-paid">Paid</label><select disabled={busy} id="account-paid" value={frequency} onChange={e => setFrequency(e.target.value as Frequency)}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annually">Yearly</option></select></div>
      </div>
      {rateType === "dividend" && <StockInvestmentFields value={investmentFields} onChange={setInvestmentFields} disabled={busy} />}
      {existing?.positionReviewRequired && <section className="panel" aria-label="Check share position"><h2>Check your share position</h2><p>Cash transfers do not buy or sell shares in Drip. Enter your provider's current share quantity, average purchase cost and remaining investment value. For a fully sold holding, enter zero shares and zero value. Recorded dividends are kept.</p><label className="check-label"><input type="checkbox" checked={positionConfirmed} disabled={busy} onChange={event => setPositionConfirmed(event.target.checked)} />I have checked these share details against my provider.</label></section>}
      {existing?.marketValuation && <p className="muted">Changing the holding, share quantity or balance replaces the market estimate with your entered provider value and updates its income baseline.</p>}
      {rateChanged && <><label htmlFor="rate-from">New rate applies from</label><input disabled={busy} id="rate-from" type="date" value={rateFrom} onChange={e => setRateFrom(e.target.value)} /></>}
      {frequency !== "daily" ? <><label htmlFor="next-payout">Next payout date</label><input disabled={busy} id="next-payout" type="date" value={next} onChange={e => setNext(e.target.value)} /></>
        : <p className="muted">Daily payments need no payout date. Predictions never change your saved balance.</p>}
      <label className="check-label"><input disabled={busy} type="checkbox" checked={reinvest} onChange={e => setReinvest(e.target.checked)} />Reinvest predicted income</label>
      {!existing && <details className="panel past-balances"><summary>Add past balances (optional)</summary>
        <p className="muted">Enter month-end balances from your provider&apos;s statements so Trends shows your history and month-on-month change straight away. Leave any month blank.</p>
        {pastDates.map((date, i) => <div key={date}><label htmlFor={`past-balance-${i}`}>Month end {new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} (£)</label><input disabled={busy} id={`past-balance-${i}`} inputMode="decimal" value={pastBalances[i]} onChange={e => setPastBalances(values => values.map((v, j) => j === i ? e.target.value : v))} /></div>)}
        {past === null && <p role="alert" className="err">Past balances must be amounts of £0 or more.</p>}
      </details>}
      <p className="muted">Your balance is the amount you enter. Keep it up to date using your provider&apos;s figures. Use the standard rate here, excluding any deferred bonus.</p>
      <label className="check-label"><input disabled={busy} type="checkbox" checked={hasBonus} onChange={e => setHasBonus(e.target.checked)} />Track a pending bonus</label>
      {hasBonus && <fieldset className="panel"><legend>Pending bonus</legend>
        <label htmlFor="bonus-amount">Pending bonus amount £</label><input disabled={busy} id="bonus-amount" inputMode="decimal" value={bonusAmount} onChange={e => setBonusAmount(e.target.value)} />
        <label htmlFor="bonus-date">Expected bonus payment date</label><input disabled={busy} id="bonus-date" type="date" value={bonusDate} onChange={e => setBonusDate(e.target.value)} />
        <p className="muted">Enter your provider&apos;s accrued amount or your own estimate. Drip predicts this amount once on the expected date; it doesn&apos;t calculate eligibility or further bonus accrual.</p>
      </fieldset>}
      {valid && <p className="muted">≈ {M.gbp(M.accountMonthlyIncome({ balance: retainsMarketBasis ? existing!.marketValuation!.recordedBalance : b, ratePct: r, rateType }))} estimated a month</p>}
      <div className="row-gap"><button className="btn" type="submit" disabled={!valid || busy}>{busy ? "Saving…" : "Save"}</button><button className="btn ghost" type="button" disabled={busy} onClick={onCancel}>Cancel</button></div>
      {error && <p role="alert" className="err">{error}</p>}
    </form>
  </>;
}
