# Driver route assignments and current attendance

In **Admin → Drivers**, each driver now has **Assign / change route** and **Students** actions. The table shows their assigned route and bus.

Choose a destination route with an active assigned bus. When it already has a driver, choose either:

- **Swap**: both drivers exchange route/bus pairs, preserving coverage.
- **Replace**: the selected driver takes the destination; the previous driver becomes unassigned. The selected driver's old route also becomes unassigned.

Review the impact and select the confirmation checkbox to save. Inactive resources, inconsistent links, stale forms and competing updates are rejected. Changes run in one MongoDB transaction. The unique bus-driver index remains in place. Boarding also uses a transaction so reassignment and attendance writes cannot race past each other.

Student bus assignments, permanent pass IDs and existing attendance records are not moved or rewritten. Driver passenger lists and today's counts use the current bus and route; historical attendance retains the driver who recorded it. Drivers see updated routes on navigation, window focus, or the next 30-second refresh. The Admin Students action lists the driver's current passengers, pickup points, permanent passes and today's attendance.

Semester is removed from the student profile UI only; stored student data is preserved.

## Visualizations

- Admin: seven-day present/absent trend, request decisions and today's attendance.
- Student: 30-day present/absent trend and attendance breakdown.
- Driver: current route's seven-day trend and today's boarded/pending/absent passengers.

Charts include dates through today in Asia/Kolkata time. Zero records are shown as empty dates, not inferred absence. Attendance views and dashboards refresh every 30 seconds while visible and on returning to the window.

## Extending demo attendance without resetting data

Preview from `backend`:

```powershell
npm run seed:attendance -- --through=2026-10-21
```

Apply the previewed missing demo records:

```powershell
npm run seed:attendance -- --through=2026-10-21 --apply
```

This is for dedicated demo/test databases only. It adds missing seeded-student weekday attendance in the current 30-weekday window. Existing records are not overwritten; current student route allocations must still match the seed. It refuses future dates and inconsistent route/bus driver links. It does not create real-world attendance.

On October 21, 2026, the user authorized synthetic backfill for October 20–21: 1,000 missing records were added to `campus_bus_seed_dev`. Total attendance increased from 15,000 to 16,000. All existing attendance documents were verified unchanged.

## Validation

- `node tests/route-assignment-integration.cjs`: 37 assertions against an isolated disposable database, including concurrent replacements, stale requests, role access, safe swaps/replacements, pass preservation, historical attendance preservation, boarding and current chart counts.
- Existing backend integration suite: 118 assertions passed.
- Frontend: 25 tests and production build passed.
- Browser smoke checks use real Atlas logins, preview route confirmation without saving, inspect allocated students, and check each dashboard and the student profile.
