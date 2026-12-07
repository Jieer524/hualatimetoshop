# Development plan

Status: proposed sequence. Each phase has a reviewable result before the next phase starts.

## Phase 0: Resolve defaults and operational limits

- Confirm currency, timezone, Chinese variant, notification time, and whether every subscribed device receives each alert.
- Confirm that household-name access is acceptable despite name collisions and unrestricted edits by anyone who knows the name.
- Recheck current Supabase free-plan limits, pausing behavior, scheduled function support, Web Push support, and hosting terms before implementation or deployment.
- Choose a static host and a Supabase project region. Keep privileged secrets outside the repository.

**Result:** an updated requirements document with no unresolved behavior that affects the schema or alert policy.

## Phase 1: App shell and data contracts

- Initialize React, TypeScript, Vite, PWA support, linting, and necessary test tools.
- Implement the English and Chinese translation structure from the start.
- Define typed request/response contracts and the version 1 JSON backup schema.
- Create a responsive shell with household entry, history, items, and settings routes.

**Check:** the app builds; both languages render on phone and desktop widths; no placeholder text is left untranslated in the shell.

## Phase 2: Database and public API

- Write migrations for households, items, purchases, push subscriptions, and notification deliveries, with indexes and uniqueness constraints.
- Deny direct anonymous table access. Implement a narrow public Edge Function API that resolves household names and validates every operation.
- Keep the privileged Supabase key and push signing key in server-side secrets. Add bounded file and field sizes and basic abuse controls.
- Define database operations that preserve item alert settings when purchases change.

**Check:** two devices opening the same household see shared updates; a different household name does not accidentally receive those records; invalid API input is rejected.

## Phase 3: Manual purchase workflows

- Build the add/edit form with item, date defaulting to household-local today, and optional price.
- Build history search/filter, item detail, deletion confirmation, and clear loading/error states.
- Normalize item names conservatively and prevent accidental duplicate item records.

**Check:** add, edit, and delete from one device are visible on another; zero and missing prices remain distinct; a failed save is visible to the user.

## Phase 4: Predictions and item settings

- Implement the documented median-gap algorithm from distinct retained dates.
- Recompute after writes, imports, and retention changes. Show no estimate until two dates exist and low confidence when only two dates exist.
- Add the shared per-item alert switch without changing purchase rows.

**Check:** same-day duplicates do not create an interval; irregular gaps use the median; turning alerts off leaves history intact.

## Phase 5: Push notifications

- Add the service worker's push and notification-click handlers.
- Ask each device for notification permission only after a user action; store subscription details server-side and remove invalid subscriptions.
- Schedule a backend job to find due items for each household timezone. Send localized messages and record delivery attempts idempotently.
- Display due and overdue items in-app whether or not push works.

**Check:** with the app closed, a permitted test device receives a notification; a denied device does not; repeated scheduled runs do not send duplicates; price is labeled as last recorded.

## Phase 6: Retention and transfer

- Add the 365-day query filter and scheduled physical cleanup.
- Implement JSON export, full-file validation, preview, atomic import, duplicate handling, and version checks.
- Implement CSV column mapping, validation, preview, and import.

**Check:** a JSON round trip into an empty household preserves all portable data; importing twice creates no exact duplicates; expired rows are excluded from history, prediction, and export.

## Phase 7: Complete translation and PWA polish

- Translate all errors, import messages, item states, and push text. Verify date and currency formatting.
- Add installation metadata, icons, accessible labels, focus behavior, and small-screen layout checks.
- Explain the household-name access model, retention, export, and notification setup in the app.

**Check:** all primary workflows work in both languages using keyboard and touch; iPhone Home Screen setup instructions are accurate.

## Phase 8: Deployment and verification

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
