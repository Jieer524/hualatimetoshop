# Import and export format

Status: version 1 JSON and CSV import/export are implemented locally in Phase 6. Hosted deployment remains pending.

## JSON household backup

Use UTF-8 JSON with a top-level `formatVersion`. Export only purchases still inside the 365-day retention window. The example IDs are illustrative.

```json
{
  "formatVersion": 1,
  "exportedAt": "2026-12-05T01:00:00Z",
  "household": {
    "name": "tan",
    "currency": "MYR",
    "timezone": "Asia/Kuala_Lumpur"
  },
  "items": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Milk",
      "alertsEnabled": true
    }
  ],
  "purchases": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "itemId": "11111111-1111-4111-8111-111111111111",
      "purchasedOn": "2026-12-05",
      "priceMinor": 650
    }
  ],
  "exportingDevice": {
    "language": "en"
  }
}
```

`priceMinor: null` means no price. `priceMinor: 0` is an entered zero price. The `exportingDevice` block is optional; importing does not change the current device's language. Push subscriptions and delivery logs are not included: they are device-specific operational data and cannot be restored usefully from a file.

### JSON import behavior

1. Read and validate the whole file before changing the database. Reject unsupported `formatVersion` values with a useful message.
2. Validate references, dates, prices, currency, timezone, lengths, and the 2 MB file limit. Unknown fields are rejected. Files may contain at most 1,000 items and 5,000 purchases.
3. Display the source household name and the current destination. Require confirmation if they differ. The destination household name does not change.
4. Preview new, exact duplicate, likely duplicate, invalid, and expired purchases. Existing IDs identify exact duplicates. Same item/date/price with a different ID is only a likely duplicate and requires a choice.
5. Merge only. Source IDs are stored separately from internal destination IDs, map item IDs by normalized name, and apply the accepted records in one database transaction. An existing item keeps its current alert setting. A new item receives the file's alert setting.
6. A replace option, if implemented, needs a separate explicit confirmation and a pre-replacement export prompt.

Export followed by import into an empty household with the same currency and time zone reproduces items, alert settings, and purchases. The destination keeps its own name. Importing the same file twice does not create duplicate purchases.

The first version uses the destination household's currency and time zone. A JSON backup with a different currency or time zone is blocked, because silently changing the unit of existing prices would be unsafe. The destination name is never changed. Imports do not replace records or change this device's language.

## CSV purchase import

CSV is for purchase rows only. The preferred headings are:

```csv
item,date,price
Milk,2026-12-05,6.50
Rice,2026-12-04,
```

- `item` and `date` are required; `price` is optional.
- Dates must be `YYYY-MM-DD`; ambiguous date formats are rejected rather than guessed.
- Price is a nonnegative decimal in the destination household currency; a blank price is missing, not zero.
- Offer column mapping and a row preview before import. Show invalid, expired, and potential duplicate rows.
- CSV does not carry item alert settings, household settings, or push subscriptions. Use JSON for a full backup.
