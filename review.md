Verdict: FIX FIRST

# Review of #1584: add root error and global error pages

Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.3, PR 2 ("LAX Admin: `app/error.tsx` and `app/global-error.tsx` (STF-9, IDS-31 LAX)"). This is in wave 0, so it rightly does not wait for the kit `RouteErrorState` (1.3 PR 1).
Reviewed head: `52f5229f`. Base: `5af55edf`.

## Blocking

### 1. "Try again" does nothing in the failure this PR exists for

`apps/shop-admin/src/components/root-error/root-error-panel.client.tsx:35` calls `reset()` and nothing else. Both pages catch errors thrown on the **server**: the staff layout's "Admin session unavailable" (STF-9) and a root layout throw (IDS-31).

In Next 15.5, `reset()` only clears the client error boundary. It re-renders the RSC payload it already has, which still holds the error, and it makes no request to the server. So when the session service comes back, "Try again" cannot recover. Staff have to reload the browser or use "Sign in again". The primary action on the page is dead.

**Reproduced** on a production build (`next start`). A temporary, uncommitted cookie switch made `(staff)/layout.tsx` or `app/layout.tsx` throw. After the page loaded, I removed the cookie and clicked "Try again":

- PR as is: **no network request**. "LAX Admin could not load" stays, for both `app/error.tsx` and `app/global-error.tsx`.
- With `startTransition(() => { router.refresh(); reset(); })` (`useRouter` from `next/navigation`): the click fetches `/orders?_rsc=…`. While the cause is still there, the error page shows again. Once the cause is gone, the layout renders and carries on (here, to the sign-in redirect). This works for **both** pages.

Fix: refresh then reset in `RootErrorPanel` as above, or `window.location.reload()` for the global page. Add a test that "Try again" calls `router.refresh()`. The test at `apps/shop-admin/src/app/root-error-pages.test.tsx:31` only checks that `reset` was called, which is the broken behaviour.

The existing `app/(staff)/error.tsx:19` has the same `reset()`-only retry. That is pre-existing and out of scope, but worth a follow-up.

## Matches the plan / audit rows

- `app/error.tsx` and `app/global-error.tsx` now exist, so a layout throw no longer shows Next's unstyled crash page. With the retry fixed, this closes **STF-9** (still marked † "verify on test" with the Bid session API down) and **the LAX Admin half of IDS-31**.
- Built on the kit `ErrorState` and `StaffButton`. No new visual design, no restyle of a shared element, and no new face: the heading computes to Montserrat and the body to Outfit. One shared panel for both pages. Small and SOLID.
- `lang="en-GB"`, `noindex`, and one `<main>` landmark. The heading is `h1` "LAX Admin could not load". `role="alert"` (from `ErrorState`) announces it. Tab order is "Try again" then "Sign in again". The error `message` and `digest` are **not** shown (checked the rendered DOM). The error is reported with `Sentry.captureException`.
- Light, dark and 375px all render cleanly, with no horizontal overflow. `app/error.tsx` follows the staff theme cookie (`data-staff-theme=dark` gives a dark canvas). `app/global-error.tsx` follows the device setting (`system`), as its comment says.

## Non-blocking

- **Plan deviation, needs an owner nod:** plan 1.3 asks for an "**inline-styled** `app/global-error.tsx`". `apps/shop-admin/src/app/global-error.tsx:9` imports `./globals.css` and the next/font fonts instead. It rendered correctly in my production run (the CSS chunk loads with the global-error bundle). It is not a defect, but it is not what the plan says, and 4.1 PR 1 will later replace it with the shared inline `GlobalErrorPage`. Either accept it and record that, or switch to inline styles now.
- `root-error-panel.client.tsx:21,40`: `returnTo` is built from `usePathname()`, so the query string is lost. I opened `/orders?x=1`, and "Sign in again" went to `returnTo=%2Forders`, so staff lose their list filters. The middleware already knows `pathname + search`. `useSearchParams` would keep it. 1.3 PR 6 (STF-74) covers return-to more broadly.
- On `app/error.tsx` the tab title stays the page's own ("Orders · LAX Admin") while the page says "LAX Admin could not load". Not wrong, just a mismatch with `global-error`'s title.

## Tests and checks (apps/shop-admin)

- `vitest run --maxWorkers=2`: 182 files, 1980 tests passed.
- `biome check .`: clean. `tsc --noEmit`: clean. `next build`: passes.
- The new test is at the right layer (component render of both pages). It needs the retry assertion above.
