# Database work for when hosting starts

The app code is ready. These are the database jobs to do once there is a live
Supabase project to work against. Nothing here has been applied.

## Before anything else

1. **Snapshot the live schema.** `supabase db dump --schema public > supabase/live-schema.sql`.
   The files in `supabase/legacy-sql/` are old and do not match what is live. The code
   uses tables and columns they never create: `stock_transfers`, `alert_state`,
   `push_subscriptions`, `corrections`, `audit_log`, `users.is_super_admin`,
   `users.can_supply`, `notifications.recipient_id`.
2. Compare that dump with the code and with `supabase/migrations/20261221000000_production_ready.sql`.
   Then apply the migration.

## Data to check

- **Supply cost was entered as the delivery total in the old form** (the label said
  "Total Cost Price"). It is now **per litre**, as the owner decided. Old rows with a huge
  `cost_price` (for example ₦38,000,000 rather than ₦1,150) need dividing by `quantity`,
  or profit for those periods will be wrong. Find them with:
  `select id, quantity, cost_price from supply_transactions where cost_price > 10000;`
- **Sale corrections made before this release** did not update `total_amount`. Recompute
  it with `update sales_transactions set total_amount = quantity_sold * price_per_litre where total_amount <> quantity_sold * price_per_litre;`
  (check the column names against the live schema first).

## Schema changes

| Change | Why | Where |
|---|---|---|
| `submission_id` on the 4 EOD tables | Retry-safe, all-or-nothing EOD | migration step 1 |
| `daily_remittance.is_duplicate` | Second log for a date is kept and flagged | migration step 2 |
| `station_tanks` (optional) | Real tank sizes for the fill % status | migration step 3 |
| `stock_ledger` subtracts `stock_transfers` | Transfers out must reduce stock | **to write**, needs the live view |
| `stock_ledger` exposes `average_cost` | COGS = litres sold × weighted-average cost | check the live view has it; `src/lib/server/data.ts` reads it |

## Make the EOD one transaction (recommended)

`src/app/actions/eod.ts` writes four tables one after another. If a write fails it
deletes what it wrote by `submission_id`, but a crash between writes could still
leave part of a log. Moving it into a Postgres function makes it truly atomic:

```sql
create or replace function public.submit_eod(payload jsonb) returns uuid
language plpgsql security invoker as $$ ... $$;
```

Then the action calls `db.rpc('submit_eod', { payload })`. The validation in
`src/lib/eod.ts` stays as it is.

## Row Level Security checklist

Every server action checks the role itself, but RLS is the final guard. Confirm that:

- managers can only read and write rows for the station in their `station_assignments` row;
- managers can update `supply_transactions` only from `pending` to `accepted` or `rejected`, for their own station;
- viewers can read but not write, except `supply_transactions` inserts when `can_supply` is true;
- `audit_log` and `corrections` are insert-only (no update, no delete) for everyone;
- `notifications` are readable and updatable only by `recipient_id = auth.uid()`;
- `push_subscriptions` belong to `user_id = auth.uid()`.

## Realtime

Turn on Realtime for `supply_transactions`, `sales_transactions`, `daily_remittance`,
`expenses` and `notifications`, or the live refresh and the unread badge will not update.
