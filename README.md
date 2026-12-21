# TAPP: Tycoon Oil & Gas operations

Station stock, fuel supplies and End-of-Day reports for Tycoon Oil & Gas. Built with
Next.js 16, Supabase and Tailwind CSS 4. It works on phones, tablets, desktops and
foldables, including spanning a hinge.

## Who uses it

| Role | Can |
|---|---|
| **Admin** | See every station, send supplies, correct records (with a reason), see analytics and the activity log. The **super admin** also manages accounts. |
| **Manager** | Run one station: accept or reject deliveries, file the daily End-of-Day log, record transfers out. |
| **Viewer** | Read-only view of stations and analytics. Can send supplies if given permission. |

## Run it locally

```bash
nvm use            # Node 22
npm ci
cp .env.example .env.local   # fill in the Supabase values
npm run dev
```

Without a database you can still check every screen at `/dev/preview/...` (see `docs/TESTING.md`).

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run check` | Typecheck, lint and unit tests |
| `npm test` | Unit tests only |
| `npm run build` / `npm start` | Production build and server |

## Business rules (decided with the owner)

- Supply cost is entered **per litre**; the form shows the delivery total.
- Stock status is the **worse** of days left (7-day average sales vs. the urgency settings)
  and tank fill (under 10% Red, up to 50% Yellow).
- Cost of goods sold = litres sold × weighted-average cost.
- A second EOD log for the same date is saved, flagged and sent to admins for review.
- All dates are Lagos time.

## Where things are

```
src/lib/            business rules, no framework code (tested)
src/lib/server/     auth checks and data loading (server only)
src/app/actions/    server actions; each one checks the caller's role itself
src/components/     shared screens (stations, station detail, analytics) and UI pieces
src/app/(role)/     routes for admin, manager and viewer
supabase/           pending migration; legacy-sql/ is historical and not the live schema
docs/               architecture spec, database to-do, testing and deployment guides
```
