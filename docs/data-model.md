# Data model and prediction rules

Status: the schema through Phase 6 is implemented locally. Prediction is calculated by `supabase/functions/_shared/prediction.ts` for each API snapshot. Hosted daily cleanup is prepared in `supabase/schedule-retention.sql`.

## Tables

### `households`

| Column | Type / rule | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Internal reference; not an access secret |
| `display_name` | Bounded text | Name shown to users |
| `normalized_name` | Unique bounded text | Lookup key for name-only access |
| `currency` | ISO 4217 code, initially `MYR` | Unit for all prices in the household |
| `timezone` | IANA timezone, initially `Asia/Kuala_Lumpur` | Date defaults, retention, and alert time |
| `created_at`, `updated_at` | Timestamp | Operational metadata |

Normalize a household name by trimming surrounding whitespace, collapsing internal whitespace, and case-folding consistently on the server. The same normalization must be used for lookup and uniqueness. Do not treat the resulting name as a credential. Household renaming is out of the first-version scope because it changes the only lookup name.

### `items`

| Column | Type / rule | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Stable item reference |
| `household_id` | Foreign key | Owning household |
| `display_name` | Bounded text | User-facing item name |
| `normalized_name` | Text, unique with `household_id` | Simple matching of repeated entries |
| `alerts_enabled` | Boolean | Shared item alert switch |
| `import_source_id` | Nullable UUID, unique per household | Portable item identity when JSON is merged into another household |
| `created_at`, `updated_at` | Timestamp | Operational metadata |

Normalize item names with trim, whitespace collapse, and case-folding. Do not automatically merge names such as `milk` and `whole milk`. Editing a purchase's item name moves that purchase to the matching item record or creates a new item; it does not rewrite other purchases.

### `purchases`

| Column | Type / rule | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Stable record and JSON import identity |
| `household_id` | Foreign key | Supports bounded household queries |
| `item_id` | Foreign key | Item purchased |
| `purchased_on` | SQL `date` | Local purchase date, without clock time |
| `price_minor` | Nullable nonnegative integer | Price in minor currency units |
| `created_at`, `updated_at` | Timestamp | Operational metadata |
| `request_id` | Nullable UUID, unique per household when present | Makes retried purchase creation idempotent |
| `import_source_id` | Nullable UUID, unique per household | Portable purchase identity across repeated JSON imports |

Multiple purchase rows on one date are allowed. Prediction uses distinct `purchased_on` values. Index by `(household_id, purchased_on)` and `(item_id, purchased_on)` for history and prediction queries. `price_minor` is nullable; zero is a valid entered price and differs from missing price.

### `push_subscriptions`

| Column | Type / rule | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Device subscription reference |
| `household_id` | Foreign key | Household receiving alerts |
| `endpoint` and push keys | Server-only text | Required Web Push delivery details |
| `endpoint_hash` | Unique digest | Prevent duplicate subscriptions |
| `locale` | `en` or `zh-CN` | Notification language for this device |
| `created_at`, `last_seen_at` | Timestamp | Cleanup of stale subscriptions |

The API must never return other devices' endpoints or keys. Switching households on a device should remove its old subscription and register it for the newly selected household if notifications remain enabled. Expired or rejected subscriptions should be deleted.

### `notification_deliveries`

| Column | Type / rule | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Delivery attempt |
| `item_id` | Foreign key | Due item |
| `subscription_id` | Foreign key | Recipient device |
| `predicted_for` | SQL `date` | Predicted purchase date |
| `status` | Small enum/text | Pending, sent, or failed |
| `attempts` | Integer, at most 3 | Bounded retries after a 30-minute lease |
| `attempted_at` | Timestamp | Audit and retry control |

A unique key on `(item_id, subscription_id, predicted_for)` prevents duplicate scheduled sends. A successful new purchase creates a new prediction date, so a later reminder can be sent. If a send fails, retry policy must avoid unbounded repeated messages.

## Derived values

Do not store a second editable copy of purchase history inside an item. The Edge Function derives the next purchase date from retained purchases on every snapshot, including after a write or a change in the household-local retention boundary. There is no prediction cache to invalidate.

### Prediction algorithm

1. Read an item's purchase dates inside the rolling 365-day window.
2. Sort and remove duplicate dates.
3. If fewer than two distinct dates remain, return no estimate.
4. Calculate day gaps between consecutive dates. Take up to the five most recent gaps.
5. Use their median, rounded to the nearest whole day, with a minimum of one day.
6. Add the interval to the latest purchase date. Mark a result based on only two dates as low confidence.

Example: purchases on May 1, May 8, and May 15 give two seven-day gaps and a next-date estimate of May 22. Two purchases on May 15 still contribute only one date.

The prediction is a heuristic. It does not use quantity, price, seasonality, or stock remaining.

### Alert price

Find the most recent retained purchase by date that has a non-null `price_minor`. Include it as `Last recorded price: ...`. If none exists, omit price. Do not label it as the future or expected price.

The API includes the last recorded price in each due item. The due list is a date estimate and remains visible when an item's alert switch is off; push sending checks the switch separately.

### Retention boundary

For household-local `today`, keep purchases with `purchased_on >= today - 364 days` and `purchased_on <= today`. Rows earlier than that are expired. API queries and exports apply this filter, and each household access physically deletes its expired rows. The hosted daily job cleans dormant households. Imports preview and skip expired purchase rows.

## Access and integrity

No person is authenticated. A household name cannot authorize access privately. To avoid exposing raw tables and privileged keys, browser requests go through validated public Edge Functions. Anonymous direct table access should be denied with database policies. The Edge Function resolves the household name, checks input limits, and performs only the supported operations. This limits the API surface but cannot stop someone who knows the household name from changing its data.

The migration adds `api_rate_buckets` for per-minute global and household quotas. The public Edge Function accepts at most 2.5 MB per request for bounded imports, enforces strict operation fields, and caps households at 1,000 items and 5,000 purchases. The quota is a basic accidental-abuse guard, not a security boundary. The daily retention job removes old quota buckets. Direct `anon` and `authenticated` grants are revoked, RLS is enabled on every table, and only the Edge Function uses a server-side Supabase secret. A local database query confirmed the RLS flags and browser-role grant state on 2026-12-06.
