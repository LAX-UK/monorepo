# BP1 evidence: Home server sections on the kit

Real Home page (`/`, signed out) of lax bid, fixture seed data only (`db:seed:local`, `db:seed:demo-full`),
captured with `scripts/real-page-shots.mjs --routes bid-home --compare origin/main`.
Full-page shots, 1440 and 375, light and dark: `before-*` is `main`, `after-*` is this branch.

## Sections captured

Cover, Also live, Bid now, Coming up, Recent results, Departments, Selling band and footer (all in
the full-page shots). The before and after files of each size and scheme are byte-identical.

## Why they are identical

The changes in this PR are not visible on the signed-out Home page:

- `lax-logo.tsx`: the 11 px, 10 px and 9 px sub-line sizes snap to `text-lax-2xs` (11 px). They apply
  only to the typeset wordmark (no logo picture) in the `header` and `auth` variants. Home draws the logo
  from its picture, and the footer variant already used `text-lax-2xs`. A change of the
  sub-line size was therefore not capturable on Home.
- `kit-adoption-rule.mjs` is a script; the three-file detector change draws nothing.

## Not captured, and why

- Home signed in: no `bid-home` signed-in route exists in the script and the e2e sign-in states were not set up in this run.
- Home loading (throttled): not captured; `loading.tsx` and `home-skeleton.tsx` were not changed (already on `PageSkeleton`/`Skeleton`).
- Footer row and results row on their own: the footer and the Recent results row are in the full-page shots; neither file has a visual change.
- Typeset wordmark (header/auth variants): not reachable on Home, see above.
- Images from external hosts are blocked in this environment, so pictures show the hatched placeholder in both before and after.
