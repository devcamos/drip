"use client";
import { useRef, useState } from "react";
import type { Account, IncomeType } from "@/lib/types";
import { displayProvider, productLabel, validDate } from "@/lib/products";
import { accountCardStyle } from "@/lib/account-colour";
import * as M from "@/lib/maths";
import { IncomeSummary } from "./IncomeSummary";
import { StockInvestmentSummary } from "./StockInvestment";
import { isCreditAccount } from "@/lib/credit-card";
import { CreditCardDetail } from "./CreditCardDetail";
import { StockPrice } from "./stocks/StockPrice";
import { StockReading } from "./stocks/StockReading";
import { useUnsavedDraft } from "./useDraftGuard";
import { AccountReviewPanel } from "./AccountReview";
import { RateMonitorPanel } from "./RateMonitor";
import { confirmAccountFiguresReviewed } from "@/lib/account-review";
import { rateHistoryLabel } from "@/lib/rate-monitor";
const today = () => M.localToday();
const fmtDate = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const incomeLabel = { interest: "Interest", dividend: "Dividend", bonus: "Bonus" };
function changeBalance(account: Account, mode: "topup" | "withdraw" | "set", amount: number, date: string, id: string): Account {
  if (mode === "topup") return M.applyTopUp(account, amount, date, id);
  if (mode === "withdraw") return M.applyWithdraw(account, amount, date, id);
  return M.applySetBalance(account, amount, date, id);
}
const eventStyle = {
  topup: { label: "Top up", className: "ok", prefix: "+" }, withdraw: { label: "Withdrawal", className: "err", prefix: "−" },
  set: { label: "Balance set", className: "", prefix: "" }, interest: { label: "Interest", className: "", prefix: "" },
};
type Props = Readonly<{ a: Account; onBack: () => void; onEdit: () => void; onDelete: () => void | Promise<boolean>; onArchive?: () => void | Promise<boolean>; onChange: (fn: (x: Account) => Account) => void | Promise<boolean>; today?: string }>;

function BalanceActions({ a, onChange }: Pick<Props, "a" | "onChange">) {
  const [mode, setMode] = useState<"topup" | "withdraw" | "set" | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState(""); const [value, setValue] = useState(""); const [date, setDate] = useState(today());
  const resetDraft = useUnsavedDraft({ value, date }, mode !== null && value !== "");
  const labels = { topup: "Top up", withdraw: "Withdraw", set: "Update balance" };
  const descriptions = {
    topup: "Adds money to your balance and records a deposit. This isn't income.",
    withdraw: "Reduces your balance and records a withdrawal. This isn't negative income.",
    set: "Enter the balance shown by your provider. This replaces your balance and updates predictions. The difference isn't recorded as income.",
  };
  const n = Number(value);
  const futureDate = validDate(date) && date > today();
  const valid = value.trim() !== "" && Number.isFinite(n) && (mode === "set" ? n >= 0 : M.round2(n) > 0) && validDate(date) && !futureDate;
  return <>
    <div className="row-gap">{(["topup", "withdraw", "set"] as const).map(action => <button key={action} disabled={busy} className={`btn ${action === "topup" ? "" : "ghost"}`} onClick={() => { if (mode && value && !confirm("Discard this unsaved balance entry?")) return; const nextValue = action === "set" ? String(a.balance) : ""; resetDraft({ value: nextValue, date }); setMode(action); setValue(nextValue); setError(""); }}>{labels[action]}</button>)}</div>
    {mode && <form className="panel" aria-label={labels[mode]} onSubmit={async event => {
      event.preventDefault(); if (!valid || submitting.current || !mode) return;
      if (mode === "withdraw" && n > a.balance) { setError("You can't withdraw more than the balance."); return; }
      const eventId = crypto.randomUUID();
      submitting.current = true; setBusy(true); setError("");
      try {
        if (await onChange(x => {
          if (mode === "withdraw" && n > x.balance) throw Object.assign(new Error("Balance changed"), { name: "StaleAccountEdit" });
          const updated = changeBalance(x, mode, n, date, eventId);
          return mode === "set" ? { ...updated, balanceReviewedAt: today() } : updated;
        }) === false) setError("Balance change could not be saved. Your entry is kept; check the message above before retrying.");
        else setMode(null);
      }
      catch { setError("Could not save the balance. Keep Drip open and retry."); }
      finally { submitting.current = false; setBusy(false); }
    }}>
      <h2 style={{ marginTop: 0 }}>{labels[mode]}</h2><p className="muted">{descriptions[mode]}</p>
      <div className="grid"><div><label htmlFor="balance-amount">{mode === "set" ? "New balance £" : "Amount £"}</label><input disabled={busy} id="balance-amount" inputMode="decimal" aria-label="amount" value={value} onChange={e => setValue(e.target.value)} /></div><div><label htmlFor="balance-date">Date</label><input disabled={busy} id="balance-date" type="date" max={today()} aria-label="date" aria-invalid={futureDate} aria-describedby={futureDate ? "balance-date-error" : undefined} value={date} onChange={e => setDate(e.target.value)} /></div></div>
      {futureDate && <p id="balance-date-error" role="alert" className="err">Use today or a past date. Future transactions cannot change your current balance.</p>}
      {a.investment && mode !== "set" && <p className="muted">This records a cash movement, without changing your shares. Afterwards, check your share details before applying another share price.</p>}
      <div className="row-gap"><button type="submit" className="btn small" disabled={!valid || busy}>{busy ? "Saving…" : "Save"}</button><button type="button" className="btn ghost small" disabled={busy} onClick={() => setMode(null)}>Cancel</button></div>
      {error && <p role="alert" className="err">{error}</p>}
    </form>}
  </>;
}

function IncomeHistory({ a, onChange }: Pick<Props, "a" | "onChange">) {
  const [amount, setAmount] = useState(""); const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [type, setType] = useState<IncomeType>(a.rateType);
  const [by, setBy] = useState<"week" | "month">("month");
  const [message, setMessage] = useState("");
  const history = a.payouts.map((p, index) => ({ ...p, index })).filter(p => p.kind === "actual").toSorted((x, y) => y.date.localeCompare(x.date));
  useUnsavedDraft({ amount, date, type }, amount !== "");
  const groups = new Map<string, number>();
  for (const p of history) {
    const period = by === "month" ? p.date.slice(0, 7) : M.weekStart(p.date);
    groups.set(period, (groups.get(period) ?? 0) + p.amount);
  }
  const valid = Number.isFinite(Number(amount)) && M.round2(Number(amount)) > 0 && validDate(date) && date <= today();
  return <section className="panel" aria-label="Income history">
    <h2 style={{ marginTop: 0 }}>Income received</h2>
    <p className="muted">Log individual payments or one monthly total. Only log each amount once. Recording income leaves your saved balance unchanged.</p>
    {history.length === 0 ? <p className="muted">No income logged yet.</p> : <>
      <fieldset className="row-gap"><legend>Group payments</legend><button className={`btn small ${by === "week" ? "" : "ghost"}`} aria-pressed={by === "week"} onClick={() => setBy("week")}>By week</button><button className={`btn small ${by === "month" ? "" : "ghost"}`} aria-pressed={by === "month"} onClick={() => setBy("month")}>By month</button></fieldset>
      <ul className="list" data-testid="income-history">{[...groups].map(([period, total]) => <li key={period}><span>{by === "week" ? `Week of ${fmtDate(period)}` : new Date(period + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</span><b className="ok">+{M.gbp(total)}</b></li>)}</ul>
      <details><summary>View payments</summary><ul className="list">{history.map(p => <li key={p.index}><span>{incomeLabel[p.incomeType ?? a.rateType]}<br /><span className="muted">{fmtDate(p.date)}</span></span><span><b>{M.gbp(p.amount)}</b><br /><button className="btn ghost small" disabled={busy} aria-label={`Remove ${incomeLabel[p.incomeType ?? a.rateType].toLowerCase()} payment of ${M.gbp(p.amount)} on ${fmtDate(p.date)}`} onClick={async () => {
        if (!confirm("Remove this recorded payment? Your balance will stay unchanged.")) return;
        setBusy(true); setMessage("");
        try {
          const saved = await onChange(x => {
            if (JSON.stringify(x.payouts) !== JSON.stringify(a.payouts)) throw Object.assign(new Error("Income history changed"), { name: "StaleAccountEdit" });
            return { ...x, payouts: x.payouts.filter((_, index) => index !== p.index) };
          });
          setMessage(saved === false ? "Payment removal could not be saved. Keep Drip open and retry." : "Payment removed. Your balance is unchanged.");
        }
        catch { setMessage("Payment removal could not be saved. Keep Drip open and retry."); }
        finally { setBusy(false); }
      }}>Remove</button></span></li>)}</ul></details>
    </>}
    <form onSubmit={async event => {
      event.preventDefault(); if (!valid || submitting.current) return;
      const payoutId = crypto.randomUUID();
      submitting.current = true; setBusy(true); setMessage("");
      try {
        const saved = await onChange(x => M.recordIncome(x, Number(amount), date, type, payoutId));
        if (saved === false) { setMessage("Income could not be saved. Keep Drip open and retry."); return; }
        setAmount(""); setType(a.rateType); setMessage("Income recorded. Update your balance separately if needed.");
      } catch { setMessage("Income could not be saved. Keep Drip open and retry."); }
      finally { submitting.current = false; setBusy(false); }
    }}>
      <label htmlFor="income-type">Payment type</label><select disabled={busy} id="income-type" value={type} onChange={e => setType(e.target.value as IncomeType)}><option value={a.rateType}>{incomeLabel[a.rateType]}</option><option value="bonus">Bonus</option></select>
      <div className="grid"><div><label htmlFor="income-amount">Amount received £</label><input disabled={busy} id="income-amount" aria-label="Income amount" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></div><div><label htmlFor="income-date">Payment date</label><input disabled={busy} id="income-date" type="date" max={today()} aria-label="Income date" value={date} onChange={e => setDate(e.target.value)} /></div></div>
      {type === "bonus" && a.bonus && <p className="muted">Recording this bonus payment clears the pending bonus so it won&apos;t be predicted again.</p>}
      <div className="row-gap"><button type="submit" className="btn small" disabled={!valid || busy}>{busy ? "Saving income…" : "Record income"}</button></div>
    </form>
    {message && <output className="muted">{message}</output>}
  </section>;
}

export function AccountDetail({ a, onBack, onEdit, onDelete, onArchive, onChange, today: reviewToday = today() }: Props) {
  const reviewPanel = <AccountReviewPanel account={a} today={reviewToday} onConfirm={() => onChange(current => {
    if (current.balance !== a.balance || current.ratePct !== a.ratePct || current.rateType !== a.rateType || current.frequency !== a.frequency || current.nextPayoutDate !== a.nextPayoutDate || JSON.stringify(current.creditCard) !== JSON.stringify(a.creditCard)) throw Object.assign(new Error("Account figures changed"), { name: "StaleAccountEdit" });
    return confirmAccountFiguresReviewed(current, reviewToday);
  })}/>;
  if (isCreditAccount(a)) return <CreditCardDetail account={a} onBack={onBack} onEdit={onEdit} onDelete={onDelete} onArchive={onArchive} onChange={onChange} reviewPanel={reviewPanel} />;
  const events = (a.events ?? []).filter(e => e.type !== "interest").toSorted((x, y) => y.date.localeCompare(x.date));
  const legacy = M.interestHistory(a.events, "month");
  const forecast = M.projection([a], 12).at(-1)!;
  return <>
    <button className="btn ghost small" onClick={onBack}>← Accounts</button>
    <div className="card" style={{ ...accountCardStyle(a.colour), marginTop: 12, cursor: "default" }}>
      <div className="row"><span className="prov">{displayProvider(a.provider)}</span><span>{productLabel(a)}</span></div>
      {a.holdingName && <div className="holding">{a.holdingName}</div>}
      {a.label && <div className="meta">{a.label}</div>}<div className="bal">{M.gbp(a.balance)}</div>
    </div>
    <p className="muted">{a.marketValuation ? "Your saved market estimate. Dividend predictions retain your recorded income assumptions." : "Your entered balance. Predictions and recorded income never change it automatically."}</p>
    {reviewPanel}
    <RateMonitorPanel account={a} onChange={onChange} />
    {a.positionReviewRequired && <section className="banner warn" aria-label="Share position needs review"><span>Check your recorded shares after this cash movement. Price updates and capital return are paused until you confirm the position.</span><button className="btn ghost small" onClick={onEdit}>Update share position</button></section>}
    {events.some(event => event.date > today()) && <p role="status" className="banner warn">An earlier entry has a future date. Check your provider's current balance and use Update balance to correct your saved figure if needed.</p>}
    {a.rateType === "dividend" && <><StockPrice key={a.id} account={a} onChange={onChange} onEdit={onEdit} onBack={onBack} /><StockInvestmentSummary account={a} onEdit={onEdit} /><StockReading holdingName={a.holdingName} /></>}
    <BalanceActions a={a} onChange={onChange} />
    <IncomeSummary accounts={[a]} />
    <section className="panel" aria-label="Income predictions"><h2 style={{ marginTop: 0 }}>Predictions</h2>
      <div className="grid">
        <div className="stat"><div className="muted">{a.rateType === "dividend" ? "Expected dividend yield" : "Standard interest rate"}</div><div className="v">{a.ratePct}%</div></div>
        <div className="stat"><div className="muted">Estimated this month</div><div className="v">{M.gbp(M.currentPeriodInterest(a))}</div></div>
        <div className="stat"><div className="muted">{a.frequency === "daily" ? "Per day (est.)" : "Estimated next payment"}</div><div className="v">{M.gbp(M.payoutAmount(a))}</div><div className="muted">{a.frequency === "daily" ? "Daily interest / income" : fmtDate(M.nextPayout(a.nextPayoutDate, a.frequency, today()))}</div></div>
        <div className="stat"><div className="muted">Estimated income over 1 year</div><div className="v">{M.gbp(forecast.income)}</div></div>
      </div>
      <p className="muted">{a.rateType === "dividend" ? "Dividend estimates use your entered annual yield, spread evenly over the year. " : "Interest estimates treat your entered rate as an annual equivalent rate (AER) and compound it daily. This month's interest also uses your rate history and logged transfers. "}Actual payments can vary. The yearly forecast assumes current rates and {a.reinvestIncome ?? a.rateType !== "dividend" ? (a.rateType === "dividend" ? "monthly reinvestment" : "daily reinvestment") : "income paid out"}.</p>
      {a.bonus && <div className="panel"><h3 style={{ marginTop: 0 }}>Pending bonus · {M.gbp(a.bonus.amount)}</h3><p className="muted">Expected {fmtDate(a.bonus.expectedDate)}. Kept outside your balance and received income.</p><p className="muted">{a.bonus.expectedDate < today() ? "The expected date has passed. Edit the date or record the payment; this bonus is excluded from future predictions." : "Included once in predictions on its expected date. Update the amount from your provider when needed."}</p></div>}
    </section>
    <IncomeHistory a={a} onChange={onChange} />
    {events.length > 0 && <section className="panel"><h2 style={{ marginTop: 0 }}>Top-ups, withdrawals and updates</h2><ul className="list" data-testid="events">{events.map((e, i) => <li key={`${e.date}-${i}`}><span>{eventStyle[e.type].label}<br /><span className="muted">{fmtDate(e.date)}</span></span><b className={eventStyle[e.type].className}>{eventStyle[e.type].prefix}{M.gbp(e.amount)}</b></li>)}</ul></section>}
    {legacy.length > 0 && <details className="panel"><summary>Previous interest estimates</summary><p className="muted">Older Drip versions added these estimates to your balance. They aren&apos;t recorded income. Your saved balance has been preserved; update it using your provider&apos;s current figure.</p><ul className="list">{legacy.map(row => <li key={row.period}><span>{row.period}</span><b>{M.gbp(row.amount)}</b></li>)}</ul></details>}
    {(a.rateHistory?.length ?? 0) > 1 && <section className="panel"><h2 style={{ marginTop: 0 }}>Rate history</h2><ul className="list">{a.rateHistory!.toReversed().map(r => <li key={r.from}><span>{r.from === "0000-01-01" ? "Since added" : `From ${fmtDate(r.from)}`}{rateHistoryLabel(r) ? <><br /><span className="muted">{rateHistoryLabel(r)}</span></> : null}</span><b>{r.ratePct}%</b></li>)}</ul></section>}
    <div className="row-gap"><button className="btn ghost" onClick={onEdit}>Edit</button>{onArchive && <button className="btn ghost" onClick={onArchive}>Archive account</button>}<button className="btn danger" onClick={onDelete}>Delete</button></div>
  </>;
}
