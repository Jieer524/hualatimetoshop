# Directory structure

The directories below exist as a planning scaffold. Empty implementation directories contain `.gitkeep` so they remain visible in version control. Named source and configuration files in this tree are **planned**, not yet implemented.

```text
TimeToShop/
├─ README.md
├─ package.json                         (planned)
├─ index.html                           (planned)
├─ vite.config.ts                       (planned)
├─ tsconfig.json                        (planned)
├─ .env.example                         (planned public values only)
├─ public/
│  └─ icons/                            PWA icons
├─ src/
│  ├─ main.tsx                          (planned app entry)
│  ├─ sw.ts                             (planned push service worker)
│  ├─ app/                              App shell and routes
│  ├─ components/                       Shared UI components
│  ├─ features/
│  │  ├─ household/                     Name entry and switching
│  │  ├─ purchases/                     Form and history
│  │  ├─ items/                         Item detail and alert switch
│  │  ├─ alerts/                        Permission and due-item UI
│  │  ├─ data-transfer/                 CSV and JSON workflows
│  │  └─ settings/                      Language, currency, timezone
│  ├─ lib/                              API client and formatting helpers
│  ├─ locales/                          English and Chinese strings
│  └─ styles/                           App styles
├─ supabase/
│  ├─ config.toml                       (planned local config)
│  ├─ migrations/                       Versioned SQL schema
│  └─ functions/
│     ├─ household-api/                 Validated public API
│     ├─ notify-due/                    Scheduled push sending
│     ├─ purge-expired/                 Scheduled history cleanup
│     └─ _shared/                       Prediction and validation helpers
├─ tests/
│  ├─ prediction/
│  ├─ import-export/
│  └─ end-to-end/
└─ docs/
   ├─ requirements.md
   ├─ directory-structure.md
   ├─ data-model.md
   ├─ data-format.md
   └─ development-plan.md
```

Implementation files should be added only in the phase that needs them. Do not place Supabase service-role keys, Web Push private keys, or real environment values in this tree.
