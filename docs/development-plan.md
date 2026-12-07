# Development plan

Status: phases 0 through 6 are implemented locally. The hosted database migrations and Edge Functions were deployed on 2026-12-07. The retention cron, Vault entries, and VAPID keys are configured. Cloudflare Workers static-asset packaging passes a local dry run, but the connected GitHub repository does not yet contain the app code. Publishing, the sender contact URI, notification cron activation, and real device checks remain in Phase 8.

## Phase 0: Resolve defaults and operational limits

**Status: completed as a planning step.** See [Phase 0 decisions and platform checks](phase-0-decisions.md). The choices below are recorded for version 1; no external service has been created.

- Confirm currency, timezone, Chinese variant, notification time, and whether every subscribed device receives each alert.
- Confirm that household-name access is acceptable despite name collisions and unrestricted edits by anyone who knows the name.
- Recheck current Supabase free-plan limits, pausing behavior, scheduled function support, Web Push support, and hosting terms before implementation or deployment.
- Choose a static host and a Supabase project region. Keep privileged secrets outside the repository.

**Result:** [requirements](requirements.md) now specifies the schema-affecting defaults and alert policy. Platform terms were checked on 2026-12-05 and must be checked again before deployment.

## Phase 1: App shell and data contracts

**Status: completed locally on 2026-12-05.** React, TypeScript, Vite, PWA generation, ESLint, and Vitest are configured. The responsive household, history, items, and settings shell supports English and Simplified Chinese. Typed API contracts and a validated version 1 JSON backup shape are in `src/contracts/`. The household name and language are remembered on this device; no shared data operation is implied yet.

- Initialize React, TypeScript, Vite, PWA support, linting, and necessary test tools.
- Implement the English and Chinese translation structure from the start.
- Define typed request/response contracts and the version 1 JSON backup schema.
- Create a responsive shell with household entry, history, items, and settings routes.

**Check:** `npm run build`, `npm run lint`, and `npm run test` pass. The local preview was inspected at phone and desktop widths; language and household selection persist after reload. `npm audit --omit=dev` found no production advisories on 2026-12-05. The full audit reported four moderate advisories in development-only PWA build dependencies (`workbox-build` through `glob` and `minimatch`); npm's proposed automatic fix would downgrade `vite-plugin-pwa` across a major version, so it was not applied. Recheck before deployment. The app deliberately displays a translated early-preview notice until backend work begins.

## Phase 2: Database and public API

**Status: completed locally on 2026-12-06.** The first migration creates the six storage and quota tables, composite household foreign keys, indexes, row-level security, explicit browser-role revocations, and server-only RPC operations. `household-api` validates JSON requests and returns scoped snapshots. The React app opens a household, refreshes its shared data on focus and every 30 seconds while visible, and shows purchase and item read views. Its later-phase write controls are not yet present. No hosted service was created.

- Write migrations for households, items, purchases, push subscriptions, and notification deliveries, with indexes and uniqueness constraints.
- Deny direct anonymous table access. Implement a narrow public Edge Function API that resolves household names and validates every operation.
- Keep the privileged Supabase key and push signing key in server-side secrets. Add bounded file and field sizes and basic abuse controls.
- Define database operations that preserve item alert settings when purchases change.

**Check:** `npm run build`, `npm run lint`, and `npm run test` passed (7 tests). `npx supabase start` applied the migration successfully. `npm run verify:phase2` passed against the served Edge Function, covering two independent clients resolving one household, shared writes, another household's isolation, rejection of cross-household deletion, malformed input, and alert-setting preservation. A database query confirmed RLS on all six tables and no direct `anon` SELECT or `authenticated` INSERT grants. Real two-device UI verification remains for Phase 3 or deployment, when purchase controls exist.

## Phase 3: Manual purchase workflows

**Status: completed locally on 2026-12-06.** The History page now adds and edits purchases with household-local date defaults, exact minor-unit price parsing, item suggestions, search and date filters, visible save errors, and a separate deletion confirmation. Item details show all retained dates and prices. The client and SQL RPC reuse a creation request ID after an uncertain response, so retrying that request does not create a duplicate purchase. The database continues to normalize item names and reuse an existing item record.

- Build the add/edit form with item, date defaulting to household-local today, and optional price.
- Build history search/filter, item detail, deletion confirmation, and clear loading/error states.
- Normalize item names conservatively and prevent accidental duplicate item records.

**Check:** build, lint, and 16 tests passed, including form-value retention after a simulated network failure, date and price boundaries, history filtering, deletion confirmation, and item detail display. `npm run verify:phase3` passed against local Supabase: independent API clients saw additions, edits, and deletion; normalized `Milk` names used one item; zero and missing prices stayed distinct; repeating a create request ID made one purchase. The new migration applied successfully. Browser layout and real two-device UI checks remain pending because the browser approval gate denied access to `http://127.0.0.1:5174` during this phase. No alternate browser surface was used.

## Phase 4: Predictions and item settings

**Status: completed locally on 2026-12-07.** The public snapshot derives each item's next date from the retained 365-day purchases, using distinct dates and the median of up to five recent gaps. It returns low confidence for exactly two dates and includes due/overdue items with the last known price. The Items page shows estimates and due items in English and Chinese. Each item has a shared alert switch that updates item metadata without changing purchase rows; push delivery remains Phase 5.

- Implement the documented median-gap algorithm from distinct retained dates.
- Recompute after writes, imports, and retention changes. Show no estimate until two dates exist and low confidence when only two dates exist.
- Add the shared per-item alert switch without changing purchase rows.

**Check:** build, lint, and 23 tests passed. Prediction tests cover one date, same-day duplicates, year boundaries, even-gap rounding, five-gap selection, the 365-day boundary, and zero price. UI tests cover due display and a failed alert save. `npm run verify:phase4` passed against local Supabase: estimates changed after additions, an edit, and a deletion; the switch worked before an estimate existed and remained off after a new purchase; another API client saw the setting; purchase history was unchanged. A browser layout check remains pending because the prior local-origin browser approval gate denied access.

## Phase 5: Push notifications

**Status: implemented locally on 2026-12-07.** A custom service worker displays pushes and opens the Items page. Settings asks for permission after a click and lets each device opt in or out. The public API stores subscription material in server-only tables and reassigns a device when its household changes. A protected `notify-due` Edge Function computes due items by household time zone, creates atomic delivery claims, sends localized Web Push payloads with the last recorded price, and removes gone or invalid subscriptions. `schedule-notify-due.sql` activates the hosted 15-minute cron after deployment secrets are provisioned.

- Add the service worker's push and notification-click handlers.
- Ask each device for notification permission only after a user action; store subscription details server-side and remove invalid subscriptions.
- Schedule a backend job to find due items for each household timezone. Send localized messages and record delivery attempts idempotently.
- Display due and overdue items in-app whether or not push works.

**Check:** build, lint, 27 tests, `npm run verify:phase5`, and `npm run verify:phase5:sender` pass locally. The local migration applied and both functions loaded. The integration checks covered subscription transfer, locale, idempotent claims, deletion cleanup, rejection of unauthenticated scheduler calls, and removal of an invalid subscription by the due sender. A real closed-app notification, denied device, and hosted cron execution remain for Phase 8 because there is no hosted HTTPS app or connected test device yet. Retry after an uncertain push-service acknowledgment can yield a duplicate.

## Phase 6: Retention and transfer

**Status: implemented locally on 2026-12-07.** The API removes expired purchases on household access, and `schedule-retention.sql` prepares daily hosted cleanup of dormant households and quota buckets. Settings links to a Data transfer page. JSON export uses a fresh server snapshot; JSON and CSV imports validate the complete file, show new/exact/likely/expired counts, require confirmation for another source household, and merge in one database transaction. JSON source IDs remain portable across households, and repeated import is idempotent. CSV allows column mapping and requires ISO dates.

- Add the 365-day query filter and scheduled physical cleanup.
- Implement JSON export, full-file validation, preview, atomic import, duplicate handling, and version checks.
- Implement CSV column mapping, validation, preview, and import.

**Check:** build, lint, unit and UI tests, and `npm run verify:phase6` pass locally. The integration check covered JSON round trip with alert settings, repeated import, likely duplicate choice, CSV merge, invalid-reference rejection, atomic rollback after a future date, expired purchase deletion, and cleanup of old quota buckets. A live export download and hosted daily cron remain for Phase 8.

## Phase 7: Complete translation and PWA polish

- Translate all errors, import messages, item states, and push text. Verify date and currency formatting.
- Add installation metadata, icons, accessible labels, focus behavior, and small-screen layout checks.
- Explain the household-name access model, retention, export, and notification setup in the app.

**Check:** all primary workflows work in both languages using keyboard and touch; iPhone Home Screen setup instructions are accurate.

## Phase 8: Deployment and verification

**Status: in progress.** All five hosted migrations are recorded as applied, a dry run reports no pending migrations, and both Edge Functions are active. A hosted `snapshot` request for a nonexistent household returned the expected 404, the browser preflight accepted `content-type, apikey`, and the scheduler rejected a call without its secret. These checks did not create household data or send a push. The retention cron is active, and Vault secrets and VAPID keys are present. The first Cloudflare build failed because its copied GitHub repository contained no Vite app and `wrangler deploy` had no static assets. A local `wrangler deploy --dry-run` now builds and packages the app successfully. The notification cron is paused until its contact URI is set and the static app is hosted. Real-device verification remains pending.

- Deploy the static app, Supabase migrations, Edge Functions, cron jobs, and secrets.
- Test from at least two real devices and browsers, including a supported iPhone Home Screen installation if iPhone support is required.
- Verify scheduled execution, push failures, service error states, and export download.
- Record the deployment steps and a recovery procedure for a paused Supabase free project.

**Check:** a new household can complete entry, sync, prediction, alert, export, and import without developer intervention.

## High-value tests

- Prediction with one date, two dates, irregular gaps, same-day duplicates, and dates crossing month/year boundaries.
- Item alert toggle before and after purchases, including an overdue item.
- Price omitted, zero, and present; alert uses the most recent retained known price.
- Import with unknown version, malformed JSON, missing item reference, duplicate IDs, ambiguous CSV date, and expired dates.
- Concurrent edits from two devices and loss of network during save.
- Retention boundary in the household timezone, including after a timezone setting change.
- Push permission denied/revoked, stale subscription, repeated cron run, and paused-service recovery.

## Release limitation

The free Supabase project may pause after low activity. No implementation on that paused project can promise a closed-app notification at the predicted time. If reminders must be dependable through long inactive periods, the hosting constraint must be revisited.
