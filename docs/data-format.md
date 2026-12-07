# Import and export format

Status: proposed version 1 format. The implementation must validate this schema before accepting a file.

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

`priceMinor: null` means no price. `priceMinor: 0` is an entered zero price. The `exportingDevice` block is optional and importing it should ask before changing the current device's language. Push subscriptions and delivery logs are not included: they are device-specific operational data and cannot be restored usefully from a file.

### JSON import behavior

1. Read and validate the whole file before changing the database. Reject unsupported `formatVersion` values with a useful message.
2. Validate references, dates, prices, currency, timezone, lengths, and file size. Ignore no unknown fields silently; either reject them or list them in the preview.
3. Display the source household name and the current destination. Require confirmation if they differ. The destination household name does not change.
4. Preview new, exact duplicate, likely duplicate, invalid, and expired purchases. Existing IDs identify exact duplicates. Same item/date/price with a different ID is only a likely duplicate and requires a choice.
5. Default to merge. Preserve stable IDs where possible, map item IDs to the destination items, and apply the accepted records in one database transaction.
6. A replace option, if implemented, needs a separate explicit confirmation and a pre-replacement export prompt.

Export followed by import into an empty household must reproduce every portable household field. Importing the same file twice must not create duplicate purchases.

## CSV purchase import

CSV is for purchase rows only. The preferred headings are:

```csv
item,date,price
Milk,2026-12-05,6.50
Rice,2026-12-04,
```

- `item` and `date` are required; `price` is optional.
- Dates are `YYYY-MM-DD` unless the user maps and explicitly confirms another detected format. Ambiguous dates must not be guessed.
- Price is a nonnegative decimal in the destination household currency; a blank price is missing, not zero.
- Offer column mapping and a row preview before import. Show invalid, expired, and potential duplicate rows.
- CSV does not carry item alert settings, household settings, or push subscriptions. Use JSON for a full backup.
