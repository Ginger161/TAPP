-- TAPP: changes the production-ready app code expects.
-- NOT APPLIED YET. Review against the live database first (see docs/DATABASE_TODO.md):
-- the SQL in supabase/legacy-sql/ is known to differ from what is live.
-- Every statement is idempotent, so it is safe to re-run.

begin;

-- 1. End-of-Day idempotency: one id per submission, shared by the four tables an EOD writes.
--    Lets a retried submit be recognised, and a failed one be cleaned up as a unit.
alter table public.sales_transactions add column if not exists submission_id uuid;
alter table public.expenses           add column if not exists submission_id uuid;
alter table public.tank_dippings      add column if not exists submission_id uuid;
alter table public.daily_remittance   add column if not exists submission_id uuid;
create unique index if not exists daily_remittance_submission_id_key
  on public.daily_remittance (submission_id) where submission_id is not null;
create index if not exists sales_transactions_submission_id_idx on public.sales_transactions (submission_id);
create index if not exists expenses_submission_id_idx           on public.expenses (submission_id);
create index if not exists tank_dippings_submission_id_idx      on public.tank_dippings (submission_id);

-- 2. Duplicate EOD logs are allowed but flagged for admin review (owner decision).
alter table public.daily_remittance add column if not exists is_duplicate boolean not null default false;
create index if not exists daily_remittance_station_date_idx on public.daily_remittance (station_id, date);

-- 3. Optional per-tank capacity. Without a row the app assumes 45,000 L.
create table if not exists public.station_tanks (
  station_id uuid not null references public.stations (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  capacity_litres numeric not null check (capacity_litres > 0),
  primary key (station_id, product_id)
);
alter table public.station_tanks enable row level security;
drop policy if exists "station_tanks read for signed-in users" on public.station_tanks;
create policy "station_tanks read for signed-in users" on public.station_tanks
  for select to authenticated using (true);
drop policy if exists "station_tanks admin write" on public.station_tanks;
create policy "station_tanks admin write" on public.station_tanks
  for all to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
  with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- 4. Helpful indexes for the dashboards' date-range queries.
create index if not exists sales_transactions_station_date_idx on public.sales_transactions (station_id, date);
create index if not exists expenses_station_date_idx           on public.expenses (station_id, date);
create index if not exists supply_transactions_station_status_idx on public.supply_transactions (station_id, status);

commit;

-- 5. NOT INCLUDED, needs the live view definition first (see docs/DATABASE_TODO.md):
--    stock_ledger must subtract stock_transfers (source_station_id, product_id, volume),
--    otherwise transferred fuel still counts as stock.
