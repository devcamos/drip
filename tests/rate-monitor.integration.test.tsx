/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { RateMonitorPanel } from "../app/RateMonitor";
import type { Account } from "../lib/types";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const account: Account = {
  id: "a1", provider: "Zopa", label: "", balance: 3000, ratePct: 7, rateType: "interest",
  productCategory: "easy-access", frequency: "monthly", nextPayoutDate: "2027-01-01",
  colour: "#000", payouts: [], createdAt: "2026-01-01", rateHistory: [{ from: "2026-01-01", ratePct: 7 }],
};

it("shows a factual listed-rate notice and confirms into monitor history", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    checkedAt: "2026-12-04T12:00:00.000Z",
    attribution: "Rates powered by DepositScout — depositscout.com",
    products: [{
      sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa", accountName: "Smart Saver",
      accountType: "Easy Access", ratePct: 6.5, accessKind: "easy", lastCheckedAt: "2026-12-01T09:00:00.000Z",
    }],
  })));
  const onChange = vi.fn(async (fn: (current: Account) => Account) => { fn(account); return true; });
  render(<RateMonitorPanel account={account} onChange={onChange} />);
  expect(await screen.findByRole("region", { name: "Listed rate update" })).toBeInTheDocument();
  expect(screen.getByText(/listed at 6\.5% AER/)).toBeInTheDocument();
  expect(screen.getByText(/Rates powered by DepositScout/)).toBeInTheDocument();
  expect(screen.queryByText(/\byou should\b|switch to/i)).not.toBeInTheDocument();
  expect(screen.getByText(/does not recommend products/i)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Confirm listed rate" }));
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  const next = onChange.mock.calls[0]![0](account);
  expect(next.ratePct).toBe(6.5);
  expect(next.rateHistory?.at(-1)?.source).toBe("monitor");
});

it("explains when the shared catalogue is unavailable", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Listed savings rates are unavailable." }), { status: 503 })));
  render(<RateMonitorPanel account={account} onChange={async () => true} />);
  expect(await screen.findByText(/Listed savings rates are unavailable/)).toBeInTheDocument();
});

it("does not render for dividend holdings", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<RateMonitorPanel account={{ ...account, rateType: "dividend", productCategory: "stocks-funds" }} onChange={async () => true} />);
  expect(screen.queryByRole("region", { name: "Listed rate update" })).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it("lets the user dismiss a notice without saving", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    checkedAt: "2026-12-04T12:00:00.000Z",
    attribution: "Rates powered by DepositScout — depositscout.com",
    products: [{
      sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa", accountName: "Smart Saver",
      accountType: "Easy Access", ratePct: 6.5, accessKind: "easy", lastCheckedAt: null,
    }],
  })));
  const onChange = vi.fn();
  render(<RateMonitorPanel account={account} onChange={onChange} />);
  await screen.findByRole("region", { name: "Listed rate update" });
  await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("region", { name: "Listed rate update" })).not.toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
});

it("surfaces a save failure when confirming the listed rate cannot persist", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    checkedAt: "2026-12-04T12:00:00.000Z",
    attribution: "Rates powered by DepositScout — depositscout.com",
    products: [{
      sourceKey: "zopa-easy-access", provider: "Zopa", providerSlug: "zopa", accountName: "Smart Saver",
      accountType: "Easy Access", ratePct: 6.5, accessKind: "easy", lastCheckedAt: null,
    }],
  })));
  render(<RateMonitorPanel account={account} onChange={async () => false} />);
  await screen.findByRole("region", { name: "Listed rate update" });
  await userEvent.click(screen.getByRole("button", { name: "Confirm listed rate" }));
  expect(await screen.findByRole("status")).toHaveTextContent(/Could not save the listed rate/);
});
