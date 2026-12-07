# Data model and prediction rules

Status: proposed relational model. SQL migrations will be written during implementation.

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
| `created_at`, `updated_at` | Timestamp | Operational metadata |

Normalize item names with trim, whitespace collapse, and case-folding. Do not automatically merge names such as `milk` and `whole milk`. Editing an item name updates its item record; it does not rewrite purchase dates or prices.

### `purchases`

| Column | Type / rule | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Stable record and JSON import identity |
| `household_id` | Foreign key | Supports bounded household queries |
| `item_id` | Foreign key | Item purchased |
| `purchased_on` | SQL `date` | Local purchase date, without clock time |
| `price_minor` | Nullable nonnegative integer | Price in minor currency units |
| `created_at`, `updated_at` | Timestamp | Operational metadata |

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
| `attempted_at` | Timestamp | Audit and retry control |

A unique key on `(item_id, subscription_id, predicted_for)` prevents duplicate scheduled sends. A successful new purchase creates a new prediction date, so a later reminder can be sent. If a send fails, retry policy must avoid unbounded repeated messages.

## Derived values

Do not store a second editable copy of purchase history inside an item. The next purchase date is derived from retained purchases. It may be calculated in a backend function and returned to clients; if cached later, the cache must be invalidated after every purchase change and retention cleanup.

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

### Retention boundary

For household-local `today`, keep purchases with `purchased_on >= today - 364 days` and `purchased_on <= today`. Rows earlier than that are expired. API queries and exports apply this filter; a scheduled job physically deletes expired rows. A backdated import outside the window is rejected or skipped after preview.

## Access and integrity

No person is authenticated. A household name cannot authorize access privately. To avoid exposing raw tables and privileged keys, browser requests go through validated public Edge Functions. Anonymous direct table access should be denied with database policies. The Edge Function resolves the household name, checks input limits, and performs only the supported operations. This limits the API surface but cannot stop someone who knows the household name from changing its data.
