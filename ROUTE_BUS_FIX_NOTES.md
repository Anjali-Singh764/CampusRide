# CampusRide update notes

## Route/bus assignment correction
- Route bus assignment now treats `null` and an empty value as Unassigned instead of validating them as MongoDB ObjectIds.
- The active controller and the legacy admin service now use the same safety rules for route/bus changes.
- Changing or unassigning a route bus is blocked when active student bus-pass allocations exist for that route.
- On a permitted bus change/unassignment, linked driver, bus, and route references are cleared/relinked in the same MongoDB transaction.
- A bus already assigned to another route cannot be selected.
- Inactive buses and buses with inactive drivers cannot be assigned.

## Dependency note
The Reports page imports `jspdf-autotable`. It is declared in `frontend/package.json`; run `npm install` in `frontend` after extracting this ZIP.

## Safety
This archive intentionally excludes `.env`, `node_modules`, and `.git`. Restore your own environment variables locally; never upload `.env` to GitHub.
