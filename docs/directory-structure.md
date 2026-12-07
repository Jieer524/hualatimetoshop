# Directory structure

Phase 6 source files and the Cloudflare Workers static-asset configuration now exist alongside the original scaffold. Empty later-phase directories contain `.gitkeep` so they remain visible in version control. Entries marked **planned** have not been implemented.

```text
TimeToShop/
├─ README.md
├─ package.json
├─ package-lock.json
├─ index.html
├─ vite.config.ts
├─ wrangler.jsonc                       Workers build and static-asset routing
├─ .node-version                       Cloudflare build Node.js version
├─ tsconfig.json
├─ eslint.config.js
├─ .gitignore
├─ .env.example                         Public Supabase URL and VAPID key example
├─ .env.production                      Public Vite build values only
├─ public/
│  └─ icons/icon.svg                    PWA icon
├─ src/
│  ├─ main.tsx                          App entry
│  ├─ sw.ts                             Push and notification-click service worker
│  ├─ app/                              App shell, routes, and translation setup
│  ├─ components/                       Shared empty-state component
│  ├─ contracts/                        Domain, API, and JSON backup contracts
│  ├─ features/
│  │  ├─ household/                     Local name selection shell
│  │  ├─ purchases/                     Entry form, history, filters, editing and deletion
│  │  ├─ items/                         Item details, estimates, due list, alert switch
│  │  ├─ alerts/                        Permission and due-item UI
│  │  ├─ data-transfer/                 JSON and CSV export/import review page
│  │  └─ settings/                      Language and per-device push control
│  ├─ lib/                              Household selection, API client, push, date and price helpers
│  ├─ locales/                          English and Chinese strings
│  └─ styles/                           Responsive app styles
├─ supabase/
│  ├─ config.toml                       Local Supabase config
│  ├─ schedule-notify-due.sql           Hosted cron activation after Vault setup
│  ├─ schedule-retention.sql            Hosted daily cleanup activation
│  ├─ migrations/                       Versioned SQL schema
│  └─ functions/
│     ├─ household-api/                 Validated public API (implemented)
│     ├─ notify-due/                    Protected scheduled push sender
│     └─ _shared/                       Prediction, validation, backup, and push helpers
├─ tests/
│  ├─ api/                              Public input validation tests
│  ├─ purchases/                        Field and UI workflow tests
│  ├─ prediction/                       Median-gap and retention tests
│  ├─ push/                             Provider, timing, and message tests
│  ├─ import-export/                    Backup, CSV, and transfer UI tests
│  ├─ i18n/                             Translation parity test
│  └─ end-to-end/                       (planned)
├─ scripts/
│  ├─ verify-phase-2.mjs               Shared API smoke check
│  ├─ verify-phase-3.mjs               Purchase workflow smoke check
│  ├─ verify-phase-4.mjs               Prediction and alert switch smoke check
│  ├─ verify-phase-5.mjs               Subscription and claim smoke check
│  ├─ verify-phase-5-sender.mjs        Due sender smoke check
│  ├─ generate-vapid.mjs               One-time signing key generation with rotation guard
│  └─ verify-phase-6.mjs               Retention and transfer smoke check
└─ docs/
   ├─ requirements.md
   ├─ directory-structure.md
   ├─ data-model.md
   ├─ data-format.md
   ├─ phase-0-decisions.md
   └─ development-plan.md
```

Do not place Supabase service-role keys or Web Push private keys in tracked files. `.env.production` contains only values that Vite deliberately embeds in the browser bundle; private local files remain ignored.
