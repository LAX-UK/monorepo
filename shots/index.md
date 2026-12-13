# Screenshots web v3

## PR #2092 feat/bid-department-pages
SHA: 5155588ea79c5bfedbd904f4bcbee48aafbb16d9
Marker: GET /departments/watches-clocks -> 200, HTML contains data-variant="object" (1 match) PASS
Fresh turbo --force build (concurrency 1), standalone server on :3000.

| file | URL | SHA | marker | page errors |
|---|---|---|---|---|
| pr-2092/departments__1440-light.png | /departments (1440-light) | 5155588 | pass | none |
| pr-2092/departments_paintings__1440-light.png | /departments/paintings (1440-light) | 5155588 | pass | none |
| pr-2092/departments_watches-clocks__1440-light.png | /departments/watches-clocks (1440-light) | 5155588 | pass | none |
| pr-2092/departments_motor-cars__1440-light.png | /departments/motor-cars (1440-light) | 5155588 | pass | none |
| pr-2092/departments__1440-dark.png | /departments (1440-dark) | 5155588 | pass | none |
| pr-2092/departments_paintings__1440-dark.png | /departments/paintings (1440-dark) | 5155588 | pass | none |
| pr-2092/departments_watches-clocks__1440-dark.png | /departments/watches-clocks (1440-dark) | 5155588 | pass | none |
| pr-2092/departments_motor-cars__1440-dark.png | /departments/motor-cars (1440-dark) | 5155588 | pass | none |
| pr-2092/departments__375-light.png | /departments (375-light) | 5155588 | pass | none |
| pr-2092/departments_paintings__375-light.png | /departments/paintings (375-light) | 5155588 | pass | none |
| pr-2092/departments_watches-clocks__375-light.png | /departments/watches-clocks (375-light) | 5155588 | pass | none |
| pr-2092/departments_motor-cars__375-light.png | /departments/motor-cars (375-light) | 5155588 | pass | none |

## PR #2074 family-kit-pr7-account-menu-theme-filter
SHA: dd63b6308efb137656411669c1dc796dc9dd11fd
Marker: git diff origin/main...HEAD --stat = 49 files, 1141 insertions(+), 63 deletions(-); built client JS (apps/web/.next/static) contains "min(100vw-2rem,22rem)" (2 chunks) and "Reset all" (13 chunks), both added by the branch. PASS
Signed in as collector@lax.bid (demo-full seed, password Password123!). Page errors: only WebSocket refused to ws://localhost:3002 (the ws app was not started; environment, not the PR) - no pageerror events, no other console errors. Failed external image loads (unsplash/DO spaces) ignored.
Notes: /search at 1440 has no filter button/sheet (filters are not a sheet on desktop), so search-filter-sheet__1440.png is the plain page. Signed-in /home redirects to My bids; home__1440-light.png is signed-out /. At 375 the signed-in menu drawer shows nav only, no account identity/Sign out rows.

| file | URL | SHA | marker | page errors |
|---|---|---|---|---|
| pr-2074/account-menu-open__1440-viewport.png | /home (menu open) | dd63b63 | pass | WS refused :3002 (x3) |
| pr-2074/account-menu-open__1440-full.png | /home (menu open) | dd63b63 | pass | none |
| pr-2074/home__1440-light-signedin.png | /home (signed in) | dd63b63 | pass | WS refused :3002 (x3) |
| pr-2074/account-menu-open__375.png | /home (menu open) | dd63b63 | pass | WS refused :3002 (x3) |
| pr-2074/search-filter-sheet__375.png | /search (filter sheet open) | dd63b63 | pass | none |
| pr-2074/search-filter-sheet__1440.png | /search (filter sheet open) | dd63b63 | pass | no filter button |
| pr-2074/artists-filter-sheet__375.png | /artists (filter sheet open) | dd63b63 | pass | none |
| pr-2074/home__1440-light.png | / (signed out) | dd63b63 | pass | none |
