"use client";
import { useEffect, useState } from "react";
import type { Account } from "@/lib/types";
import { confirmMonitoredRate, rateMonitorNotice, type RateCatalogue, type RateMonitorNotice } from "@/lib/rate-monitor";
import { localToday } from "@/lib/maths";

type Props = Readonly<{
  account: Account;
  onChange: (fn: (current: Account) => Account) => void | Promise<boolean>;
}>;

export function RateMonitorPanel({ account, onChange }: Props) {
  const [notice, setNotice] = useState<RateMonitorNotice | null>(null);
  const [attribution, setAttribution] = useState("");
  const [checkedAt, setCheckedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setNotice(null); setStatus(""); setUnavailable(false);
    if (account.rateType !== "interest") return;
    void (async () => {
      try {
        const response = await fetch("/api/rates/catalogue", { credentials: "same-origin" });
        if (cancelled) return;
        if (!response.ok) { setUnavailable(true); return; }
        const body = await response.json() as RateCatalogue;
        if (cancelled) return;
        setAttribution(body.attribution || "Rates powered by DepositScout");
        setCheckedAt(body.checkedAt || "");
        setNotice(rateMonitorNotice(account, body.products ?? [], localToday()));
      } catch {
        if (!cancelled) setUnavailable(true);
      }
    })();
    return () => { cancelled = true; };
  }, [account.id, account.provider, account.productCategory, account.ratePct, account.rateType, account.monitorSourceKey]);

  if (account.rateType !== "interest") return null;
  if (unavailable && !notice) {
    return <p className="muted" role="status">Listed savings rates are unavailable right now. Your saved rate is unchanged.</p>;
  }
  if (!notice) return null;

  return <section className="panel" aria-label="Listed rate update">
    <h2 style={{ marginTop: 0 }}>Listed rate update</h2>
    <p>{notice.summary}</p>
    <p className="muted">This is a factual comparison with a publicly listed rate. Drip does not recommend products or tell you whether to change accounts. Confirm only after checking your provider.</p>
    <p className="muted">{attribution}{checkedAt ? ` · Catalogue checked ${new Date(checkedAt).toLocaleString("en-GB")}` : ""}{notice.lastCheckedAt ? ` · Provider page last verified ${new Date(notice.lastCheckedAt).toLocaleString("en-GB")}` : ""}</p>
    <div className="row-gap">
      <button className="btn small" disabled={busy} onClick={async () => {
        setBusy(true); setStatus("");
        try {
          const today = localToday();
          const ok = await onChange(current => {
            if (current.id !== account.id || current.ratePct !== account.ratePct) throw Object.assign(new Error("Account figures changed"), { name: "StaleAccountEdit" });
            return confirmMonitoredRate(current, notice, today, today);
          });
          if (ok === false) setStatus("Could not save the listed rate. Keep Drip open and try again.");
          else { setStatus("Listed rate saved to your history."); setNotice(null); }
        } catch { setStatus("Could not save the listed rate. Keep Drip open and try again."); }
        finally { setBusy(false); }
      }}>{busy ? "Saving…" : "Confirm listed rate"}</button>
      <button className="btn ghost small" disabled={busy} onClick={() => setNotice(null)}>Dismiss</button>
    </div>
    {status ? <p role="status" className="muted">{status}</p> : null}
  </section>;
}
