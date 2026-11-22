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

## Fixes after review

Fix commits on `fix/shop-admin-root-error`: `b660962f` (fixes), `03569e79` (merge of `origin/main`), `a810407e` (motion rule follow-up).

- **Blocking 1, "Try again" does nothing** → `b660962f`. `RootErrorPanel` (`app/error.tsx`) now runs `startTransition(() => { router.refresh(); reset(); })`. `app/global-error.tsx` calls `window.location.reload()`, because the root layout itself failed. Tests check that `refresh` is called before `reset`, and that the global page reloads. Checked again on a production build (`next start`) with a temporary, uncommitted cookie switch that throws in `(staff)/layout.tsx` or `app/layout.tsx`. For both pages, "Try again" sends a server request. While the cause is still there, the error page comes back. Once it clears, the layout renders and moves on (to sign-in).
- **Plan deviation, global-error not inline-styled** → `b660962f`, `a810407e`. `app/global-error.tsx` no longer imports `globals.css`, `next/font` or the kit components that need Tailwind. A `<style>` block in the page carries the staff token values (canvas, surface, line, fg, muted, ink, on-ink, hover and pressed overlays, shadow-xs), with dark values under `prefers-color-scheme: dark`. It also carries the kit `ErrorState` and `StaffButton` metrics: a 512px card with a 12px radius, the 96px "askew" `LaxIllustration`, a 14/20 semibold title, 13/20 muted text, 36px buttons with a 6px radius and a 2px focus ring offset by 2px. Fonts use the stack `Montserrat` / `Outfit`, then `ui-sans-serif, system-ui, …`. The production build loads no stylesheets for this page. Screenshots in light, dark and at 375px match the kit page, with the system face as the fallback and no horizontal overflow. There is no button transition, because `motion-staff.test.ts` allows no new literal durations.
- **`returnTo` lost the query** → `b660962f`. `useRootErrorRecovery` reads `location.pathname + location.search` after mount, which avoids a hydration mismatch, and passes it through `safeReturnTo`. For example, `/orders?status=open` gives `returnTo=%2Forders%3Fstatus%3Dopen`. There is a test for this.
- **Tab title mismatch on `app/error.tsx`** → `b660962f`. `app/error.tsx` renders `<title>LAX Admin could not load</title>`, which React hoists into the head. Confirmed in the production build.
- Out of scope, not changed: the `reset()`-only retry in `app/(staff)/error.tsx`.

Checks (apps/shop-admin, after merging `origin/main`): `vitest run --maxWorkers=2` passed 182 files and 1983 tests. `biome check .` is clean. `tsc --noEmit` is clean. `next build` passes.
