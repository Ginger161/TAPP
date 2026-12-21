# Testing TAPP

## Automated checks

```bash
npm ci
npm run check        # TypeScript + lint + unit tests
npm run build        # production build (needs the NEXT_PUBLIC_SUPABASE_* values set)
```

The unit tests in `src/lib/__tests__` cover the business rules: Lagos dates, stock
status (days left and tank fill, whichever is worse), weighted-average cost of goods sold,
EOD validation, timeframes and CSV safety.

## Checking layouts without a database

`npm run dev`, then open these pages. They use made-up data and return 404 in production builds.

| Page | Shows |
|---|---|
| `/dev/preview/admin-overview` | Admin home: all stations, most urgent first |
| `/dev/preview/viewer-overview` | Viewer home (no supply button) |
| `/dev/preview/admin-station` | Station detail with ledger and corrections |
| `/dev/preview/admin-supply` | Send supply (cost per litre, live total) |
| `/dev/preview/admin-users` | Users and station assignments |
| `/dev/preview/analytics` | Profit and loss, year on year |
| `/dev/preview/manager-home` / `manager-home-done` | Manager home, before and after the day's EOD |
| `/dev/preview/manager-eod` | End-of-Day form |
| `/dev/preview/manager-supplies` | Accept or reject deliveries, transfers |

Screenshots at every size (280px fold cover, phones, open foldable, tablets, desktop,
and a foldable spanning its hinge), plus a check for sideways scrolling:

```bash
npx playwright install chromium
node scripts/dev/screenshots.mjs ./screenshots http://localhost:3000
```

In Chrome DevTools you can also emulate a foldable: Device toolbar → a dual-screen
device, or *Rendering → Emulate viewport segments*.

## Manual QA script (once the database is connected)

Use three test accounts: one admin (super admin), one manager assigned to a station,
and one viewer. Do each step on a phone and on a desktop.

### Sign in
- [ ] Wrong password shows "That email and password do not match an account."
- [ ] Each role lands on its own home: admin and viewer on Stations, manager on Home.
- [ ] A signed-out visit to any page goes to the sign-in page.
- [ ] A manager typing `/admin/dashboard` is sent back to their home.

### Admin: supplies
- [ ] Send supply: 33,000 L at ₦1,150 per litre shows a total of ₦37,950,000.
- [ ] The manager gets a notification. The delivery shows as waiting on both homes.
- [ ] Edit the pending supply (pencil icon). The change shows for the manager.
- [ ] Stock does **not** change until the manager accepts.

### Manager: deliveries
- [ ] Accept the delivery. Stock goes up by exactly that amount. The admin is notified.
- [ ] Send another and reject it with a reason. The admin sees the reason.
- [ ] Pressing Accept twice quickly (or on two phones) adds the stock only once.

### Manager: End-of-Day
- [ ] Type meter readings. Litres fill in by themselves (close − start).
- [ ] Close meter lower than start meter shows an error on that field.
- [ ] Leave a closing dip blank. Submit is blocked and the page scrolls to it.
- [ ] Enter an "Others" expense without a note. Submit is blocked.
- [ ] Turn on airplane mode and fill the form, then close the tab and reopen it: the draft comes back.
- [ ] Submit. Balance due = sales − expenses − POS − cash. You land on Home and today shows as done.
- [ ] Submit a second log for the same date. A warning asks first; if sent, the admin sees "sent a second EOD log".
- [ ] A future date, or one more than 14 days back, is refused.

### Admin: corrections and audit
- [ ] On a station, correct a sale's litres with a reason. Its total changes and "corrected by" shows.
- [ ] The Activity log shows the correction, the supply and the EOD with who did each.

### Stock status
- [ ] A product with under 3 days of stock or a tank under 10% full shows **Red**; the reason is in words.
- [ ] Red stations are listed first.

### Users (super admin)
- [ ] Create a manager without a station: refused. With a station: works.
- [ ] Move a manager: needs your password, and appears in the Activity log.
- [ ] You cannot change your own role.
- [ ] A non-super admin sees the page but cannot change anything.

### Viewer
- [ ] Sees stations and analytics, cannot correct records.
- [ ] Send supply shows only when "Can send supplies" is on for them.

### Analytics
- [ ] Changing period or station updates the figures and the address bar (shareable link).
- [ ] Download CSV opens cleanly in Excel. Names starting with `=` are not run as formulas.

### Notifications
- [ ] The unread badge goes up when a notification arrives and clears after viewing.
- [ ] Turn on push, then "Send test": a phone notification arrives. Tapping it opens TAPP.
