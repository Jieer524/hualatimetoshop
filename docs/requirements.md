# Requirements and constraints

Status: version 1 specification, updated 2026-12-07. Phases 0–6 are implemented locally. The hosted database and Edge Functions are deployed; static hosting and live push verification are pending.

## Goal and scope

TimeToShop is a simple mobile-friendly web app for a few people to track a shared household's purchases and receive reminders about items they may need to buy again. The same household name opens the same data on different devices. The intended hosting cost is zero within free-plan limits.

### Included

- Manual purchase entry and correction.
- Shared household history and item tracking.
- Prediction from purchases on distinct dates.
- Item-level alert switches and push notifications while the app is closed.
- CSV purchase import and versioned JSON export/import.
- English and Simplified Chinese interface.
- Rolling 365-day retention of purchase records.

### Excluded from the first version

- Receipt images and OCR.
- User accounts, passwords, email addresses, ownership roles, and private household access.
- Price prediction, shopping lists, inventory quantities, and automatic store integrations.
- A guarantee of notification delivery or offline editing.

## Functional requirements

### R1. Household selection and sharing

1. A person enters a household name to open or create a household. No account or password is requested.
2. Leading/trailing whitespace is removed and matching is case-insensitive. The original display name is retained. `Tan` and ` tan ` must resolve to the same household.
3. The chosen household name may be remembered on that device for convenience and may be switched or cleared.
4. All devices using the same normalized name see the same purchases, items, and item alert settings after syncing.
5. Anyone who knows or guesses the household name may read and change that household's data. The UI must state this before the first use. A common name can collide with another group's name.
6. No personally identifying sign-in data is requested. Web Push subscriptions are stored only if a device opts in to notifications.

### R2. Purchase history

1. A purchase requires a nonempty item name and a valid purchase date. The date field defaults to the current date in the household timezone.
2. Price is optional. If entered, it must be a nonnegative amount in the household currency. Store it as integer minor units, not a floating-point amount.
3. A person can add, search, view, edit, and delete purchases. Destructive actions require a clear confirmation.
4. History is displayed newest first. Item detail shows all retained purchase dates and any entered prices.
5. Two purchases of one item on the same date may remain separate history records, but count as one date for prediction. Imported exact duplicates are flagged before saving.
6. Names differing only by case or surrounding whitespace map to the same item within a household. More complex aliases are not merged automatically.
7. The app must show save errors and avoid silently losing an edit if the backend is unavailable.

### R3. Prediction

1. An item needs at least two distinct retained purchase dates before a next-date estimate exists.
2. The estimate uses the median of up to the five most recent gaps between distinct purchase dates. Round a fractional median to the nearest day, with a minimum interval of one day.
3. The next date is the most recent purchase date plus that interval, in the household timezone.
4. Estimates based on two dates are marked low confidence. All estimates are presented as guidance, not certainty.
5. Recalculate after a purchase is added, edited, deleted, imported, or removed by retention.
6. An item with no estimate can still have its alert switch set, but no predicted-date push is sent.

### R4. Alerts

1. Every item has an alert on/off switch shared by the household. Changing it must not modify purchase records. New items start with the switch on; each device must still opt in to system notifications.
2. Each device separately opts in to system notifications. A device that declines permission can still see due items in the app.
3. On the predicted date, a scheduled backend check attempts one push per item per subscribed device. Delivery records prevent repeated sends after a successful acknowledgment and permit bounded retries after failures.
4. The notification names the item and predicted date. If a retained purchase has a price, include the most recent known price labeled **last recorded price**; omit price otherwise.
5. Show due and overdue items in the app, including when a push was missed. A new purchase or disabled alert removes the item from future push runs until its state warrants a new reminder.
6. Notification text follows the subscribed device's English or Chinese setting.
7. The first-version send time is 09:00 in the household timezone. A delayed job may send a late notification, labeled overdue when appropriate.

### R5. Retention

1. Purchase history contains at most the current local date and the preceding 364 dates, a 365-day window. Older purchases are excluded from reads, predictions, exports, and imports.
2. A scheduled cleanup deletes expired purchase rows. Normal API reads also enforce the cutoff if cleanup has not run yet.
3. Item names and alert switches are separate metadata and may remain after their last purchase expires. An item without two retained dates has no prediction.
4. An export contains only data still retained at export time. The app must explain that expired purchases cannot be recovered later.
5. If Supabase is paused, physical cleanup may be delayed until it resumes. The active API must filter expired rows immediately when available again.

### R6. Import and export

1. Export a versioned JSON file containing every portable household field: household name, currency, timezone, items, item alert settings, and retained purchases. Include the exporting device's language preference as optional metadata.
2. Import that same JSON schema into the current household, with a preview of new, duplicate, conflicting, and expired rows. Invalid files are blocked with an error. Confirm a household-name mismatch before importing.
3. Imports merge with existing records. Exact stable-ID duplicates are skipped; likely duplicates from different IDs are shown for review. Version 1 does not offer replacement.
4. CSV import accepts purchase rows with item, date, and optional price. Provide column mapping and a preview. CSV cannot restore item alert settings.
5. Validate size, structure, dates, prices, and references on the server. Apply an accepted import atomically, so a failed import does not leave half the records.
6. Device push subscriptions are not portable. Importing into another deployment or device requires opting in there; importing into an existing household does not remove its subscriptions.
7. The destination retains its household name, currency, and timezone. Currency or timezone mismatch blocks import because no conversion is implemented.

### R7. Languages and usability

1. Every screen, form label, validation message, alert, and notification is available in English and Simplified Chinese.
2. Each device can switch language at any time. The setting is local to that device; it does not change other members' devices.
3. Dates and prices are formatted for the chosen language and household currency. Stored dates and amounts do not change when language changes.
4. Layout works on common phone and desktop widths. Forms remain usable with keyboard and screen-reader labels.
5. The PWA can be installed from a browser. Network access remains necessary for household synchronization.

## Inputs and outputs

| Input | Validation | Output |
| --- | --- | --- |
| Household name | Nonempty, normalized, bounded length | Shared household view |
| Item name and date | Nonempty name, valid date inside retention window | Purchase and recalculated estimate |
| Optional price | Nonnegative amount in household currency | Stored last recorded price |
| Item alert switch | Item exists | Push eligibility changes; history unchanged |
| Notification permission | Browser/device grants it | Device push subscription |
| CSV purchase file | Header mapping, row validation, preview | Accepted purchase rows |
| TimeToShop JSON file | Supported version, valid references, preview | Restored portable household data |
| Export action | Household is available | Downloadable versioned JSON backup |
| Language choice | `en` or `zh-CN` | Translated local interface and device alerts |

## Constraints and precautions

- **No privacy boundary:** the household name is an identifier, not a secret or authentication mechanism. Do not enter sensitive information. API validation and rate limiting reduce misuse but cannot establish ownership.
- **Free Supabase availability:** free projects may pause after low activity. Sync, scheduled cleanup, and closed-app pushes cannot run during a pause. The app must show the service error and catch up on due items after service resumes. This is a best-effort reminder, not a reliable alarm service.
- **Push permission and platform support:** each device must grant permission. On iPhone, Web Push requires the web app to be added to the Home Screen. Device settings, connectivity, and platform delivery can delay or suppress notifications.
- **No accidental secret exposure:** the privileged Supabase key and Web Push private key stay in server-side secrets. Direct anonymous access to database tables is denied; public requests go through validated Edge Functions. This protects infrastructure, but does not make a household private.
- **One currency per household:** switching currency changes the display unit for existing amounts unless conversion is implemented. The first version should require confirmation before changing it and must not silently convert historical prices.
- **Backups:** JSON exports are the user's portable backup. Free-plan database backup availability and quotas should be rechecked before deployment.

## First-version defaults and decisions

- Currency: MYR for version 1. Changing it requires a later migration and a clear policy for existing prices.
- Timezone: `Asia/Kuala_Lumpur` for version 1. Changing it requires a later migration and a clear policy for stored purchase dates.
- Second language: Simplified Chinese (`zh-CN`). Language choice is per device.
- Alert recipients: every subscribed device in the household.
- Alert timing: 09:00 local time on the predicted date, with no advance warning.
- Item alert switch: on for a newly created item, independently changeable afterward.
- Access: household name only, with the collision and unrestricted-edit risk accepted for this version.
- Static host: Cloudflare Workers static assets, live at `hualatimetoshop.jieer524.workers.dev`. The existing Supabase project is in `ap-southeast-2` (Sydney); household dates and reminder timing still use `Asia/Kuala_Lumpur`.

Details, evidence, and operational consequences are in [Phase 0 decisions](phase-0-decisions.md). These defaults can be revised before implementation if the household needs different behavior.

## Primary documentation to recheck before deployment

- [Supabase free-project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Supabase scheduled Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions)
- [WebKit Web Push for Home Screen apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
