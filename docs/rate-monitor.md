# Listed savings-rate monitor

Drip can show a factual comparison when a publicly listed UK savings rate differs from the rate saved on an interest account. The user must confirm before anything is written to `rateHistory`.

## Privacy

- The server fetches a **shared** DepositScout catalogue for known providers only.
- The client matches that catalogue against **local** accounts.
- Gamertags, balances, account IDs and holdings are never sent to DepositScout or included in catalogue responses.

## Behaviour

1. Daily cron (`/api/rates/refresh`, `CRON_SECRET`) refreshes the catalogue with ETag reuse (≤24h cache).
2. Account detail loads `/api/rates/catalogue` and, when exactly one product matches, shows a non-advice notice.
3. Confirm records `rateHistory` with `source: "monitor"` and pins `monitorSourceKey`.
4. Attribution must remain visible: “Rates powered by DepositScout”.

Ambiguous matches stay silent. Dividend holdings and credit cards are out of scope.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DRIP_DEPOSITSCOUT_API_KEY` (or `DS_API_KEY`) | Server-side DepositScout bearer key |
| `CRON_SECRET` | Authorizes catalogue refresh |

Without an API key the catalogue route returns 503 and the UI explains that listed rates are unavailable. Local/CI tests mock the catalogue.
