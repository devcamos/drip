# Drip architecture

Drip is a local-first Next.js PWA. Financial data is encrypted in the browser; the backend stores encrypted cloud copies, authentication metadata and user-submitted feedback. This page describes the current implementation, not a proposed live market-price or bank integration.

## C4 level 1: system context

```mermaid
flowchart LR
    User["Person using Drip"] -->|"Records balances, income and repayment plans"| Drip["Drip<br/>Personal finance PWA"]
    Drip -->|"Public currency pair only"| FX["Frankfurter<br/>Reference exchange rates"]
    Drip -->|"Generic reminder via Web Push"| Push["Browser / operating-system push service"]
    Push -->|"Notification, if permitted"| User
```

The user enters balances, yields, share prices and dates. Drip does not retrieve bank balances or live share prices, or make payments. Notifications depend on device support, permission and delivery; they do not confirm that a provider has paid.

## C4 level 2: containers

```mermaid
flowchart LR
    User["Person"] --> UI
    subgraph Browser["Browser / installed PWA · same origin"]
        UI["Next.js / React UI"] --> Domain["Domain and crypto modules"]
        Domain --> IDB[("IndexedDB<br/>encrypted local vault")]
        Worker["Service worker<br/>offline shell and push"] --> UI
    end
    UI -->|"HTTPS authentication"| Auth
    Domain -->|"Encrypted vault envelope over HTTPS"| Cloud
    UI -->|"Opt-in reminder schedule"| Notify
    UI -->|"Explicit feedback message"| Feedback
    UI -->|"Public currency pair"| Exchange
    Auth --> Incidents
    Cloud --> Incidents
    Notify --> Incidents
    Feedback --> Incidents
    Exchange --> Incidents
    Incidents -->|"Preview alert when configured"| Slack
    subgraph Vercel["Vercel · Next.js application"]
        Auth["Better Auth + device routes"]
        Cloud["Cloud vault API"]
        Notify["Notification API + dispatch"]
        Feedback["Authenticated feedback API"]
        Exchange["Exchange-rate API"]
        Rates["Savings-rate catalogue API"]
        Incidents["API error boundary<br/>server/incidents"]
        Cron["Production daily cron"] --> Notify
        Cron --> Rates
    end
    Auth --> DB[("Neon Postgres")]
    Cloud --> DB
    Notify --> DB
    Feedback --> DB
    Agent["Authorised triage agent"] -->|"Queries feedback when invoked"| DB
    Notify -->|"Generic Web Push"| Push["Push provider"]
    Push --> Worker
    Exchange --> FX["Frankfurter"]
    Rates --> DepositScout["DepositScout<br/>shared public rates"]
    Slack["Slack #incidents"]
```

The app origin matters for browser storage, cookies and passkeys. Preview and Production use separate environments and secrets. Cron runs automatically in Production; Preview requires a controlled manual dispatch for testing.

```mermaid
flowchart LR
    VercelPreview["Vercel Preview deployment"] -->|"success status · exact URL and commit SHA"| GitHubAction["GitHub Actions<br/>Checkly integration"]
    GitHubAction -->|"runs the checked-out commit"| Checkly["Checkly<br/>synthetic browser check"]
    Checkly -->|"HTTPS + Preview-only bypass<br/>synthetic account"| VercelPreview
    Checkly -->|"result for deployment SHA"| GitHubCheck["GitHub Check<br/>PR gate when required"]
    Checkly -->|"failure and recovery alerts<br/>after channel setup"| Incidents["Slack #incidents"]
```

The Checkly path is restricted to Preview and is activated only after its account,
GitHub connection, synthetic test account, protected-deployment bypass and Slack
alert channel are configured. See [Checkly Preview setup](checkly-preview.md).
The Preview branch alias remains Better Auth's canonical base URL. For a
deployment-triggered check, Drip additionally trusts only that deployment's
exact Vercel `VERCEL_URL` origin; it does not trust arbitrary `*.vercel.app`
origins.

## C4 level 3: components and trust boundaries

```mermaid
flowchart TB
    subgraph Browser["Browser trust boundary"]
        View["Accounts, settings and payments UI<br/>app/"] --> Logic["Account calculations and validation<br/>lib/maths · products · credit-card"]
        View --> Session["Device session and unlock<br/>lib/device-session · password-login · passkey-unlock"]
        Session --> Vault["Local vault and Web Crypto<br/>lib/db · local-vault · crypto"]
        Logic --> Vault
        Vault --> Local[("IndexedDB ciphertext and metadata")]
        Vault --> Sync["Cloud sync<br/>lib/cloud"]
        View --> Schedule["Reminder schedule<br/>lib/payment-reminders"]
        View --> FeedbackUI["Feedback form<br/>app/Feedback"]
        View --> HandleUI["Profile gamertag settings<br/>app/accounts/ProfileSettings"]
        View --> RateUI["Listed-rate confirm UI<br/>app/RateMonitor · lib/rate-monitor"]
        Schedule --> Phone["Phone-reminder client<br/>lib/phone-reminders"]
    end
    subgraph Server["Server trust boundary"]
        Auth["Authentication and device limits<br/>server/auth · device-sessions"]
        API["Authenticated vault route<br/>app/api/cloud"]
        PushAPI["Reminder validation and dispatch<br/>server/notifications/"]
        FeedbackAPI["Feedback validation and inbox<br/>server/feedback/"]
        HandleAPI["Profile handle reservation<br/>app/api/identity/handle · server/handle-reservations"]
        RatesAPI["Shared savings-rate catalogue<br/>app/api/rates · server/deposit-scout"]
        ErrorBoundary["API error boundary and correlation<br/>server/incidents.ts"]
        DB[("Postgres<br/>auth metadata, encrypted vaults,<br/>reminders and submitted feedback")]
        Auth --> DB
        API --> DB
        PushAPI --> DB
        FeedbackAPI --> DB
        HandleAPI --> DB
        Auth --> ErrorBoundary
        API --> ErrorBoundary
        PushAPI --> ErrorBoundary
        FeedbackAPI --> ErrorBoundary
        HandleAPI --> ErrorBoundary
        RatesAPI --> ErrorBoundary
    end
    Session --> Auth
    Sync --> API
    Phone --> PushAPI
    FeedbackUI --> FeedbackAPI
    HandleUI --> HandleAPI
    RateUI -->|"catalogue only · no holdings"| RatesAPI
    RatesAPI --> DepositScout["DepositScout"]
    ErrorBoundary -->|"5xx only · bounded delivery"| Slack["Slack #incidents"]
```

- **Keys and data:** the local vault uses AES-GCM encryption. Usable vault keys are held in page memory while unlocked; the server receives an encrypted cloud envelope, not the financial plaintext or recovery root. Authentication and reminder metadata remain server-side.
- **Sessions and devices:** Better Auth verifies cloud sessions. Drip limits active cloud sessions to four device profiles; local unlock and cloud authentication are separate. See [session policy](session-policy.md) and [device management](device-management.md).
- **Profile name changes:** cloud sign-in passkeys provide a fresh, five-minute, one-use server session proof before a display gamertag rename. The marker is server-written and hidden from clients; the rename and proof consumption share one Postgres transaction. Password authentication alone cannot authorize a rename. See [gamertag reservation](design/gamertag-reservation.md).
- **Sync:** local data is the working copy. Cloud writes use version checks; conflicts are surfaced rather than merged automatically. A cloud restore contains only data that successfully synced.
- **Listed rates:** a shared DepositScout catalogue is cached server-side and matched locally. Confirming a listed rate writes `rateHistory` with `source: "monitor"`; the server never receives which products a user holds. See [rate monitor](rate-monitor.md).
- **Reminders:** schedule dates, frequencies and time zone leave the encrypted vault; push endpoints are encrypted at rest. Notifications omit account names and financial values. See [payment notifications](payment-notifications.md).
- **Feedback:** the user deliberately submits a message and chosen area. Feedback is not end-to-end encrypted and is readable by authorised reviewers; no account records are automatically attached. An authorised agent can query it when invoked. See [feedback and agent triage](feedback.md).
- **Incidents:** API 5xx responses and uncaught route exceptions receive a correlation reference and a short-lived, best-effort Slack alert when `DRIP_INCIDENT_SLACK_WEBHOOK` is configured. Alerts contain environment, route, method, status, error class and a one-way fingerprint; they omit request data, cookies, credentials, account values and raw error messages. Slack failures do not replace the app response. Configure and exercise the webhook in Preview first; Production credentials are not part of this change. See [incident reporting](incidents.md).
- **Preview verification:** Checkly receives only a dedicated synthetic account's login and expected account summary. The deployment bypass credential is sent as a secret header; Production credentials and user data are excluded. Browser screenshots, video and traces are disabled. The external Checkly GitHub Check identifies the deployed commit; it becomes a merge gate only after the repository explicitly requires that check. Slack notifications route to `#incidents` once the account channel is connected. See [Checkly Preview setup](checkly-preview.md).
- **Compatibility:** encrypted data versions and the IndexedDB schema fence older writers when needed. Review [account workflows](account-workflows.md), migrations and old-to-new upgrade evidence before changing storage or recovery.

## Verification and deployment

Run the relevant tests and the full [regression gate](testing/regression-policy.md) for application changes. Use isolated databases and synthetic accounts for Preview tests. The Checkly deployment check runs only after its external account and environment are configured; a code change alone does not establish hosted-login verification. Production migrations and secrets are environment-specific; do not copy Preview data or secrets into Production. The app's live URL and release history are linked from the [README](../README.md).
