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

## Final recheck

Verdict: SHIP

Rechecked PR head `a810407e` against `origin/main` `aece38ae` on 2026-11-22. The PR branch was not
changed. The PR diff against `main` is four files: `app/error.tsx`, `app/global-error.tsx`,
`components/root-error/root-error-panel.client.tsx` and `app/root-error-pages.test.tsx`. It merges
with current `main` with no conflict (`git merge-tree`).

### Blocking 1 ("Try again" does nothing): fixed

- `app/error.tsx` uses `RootErrorPanel`, whose retry is
  `startTransition(() => { router.refresh(); reset(); })`
  (`apps/shop-admin/src/components/root-error/root-error-panel.client.tsx:50-54`). This refetches
  the server payload before it clears the boundary, so a staff layout failure (session service
  down, STF-9) recovers once the cause clears.
- `app/global-error.tsx:41` calls `window.location.reload()`, because the root layout itself
  threw and there is nothing to refresh into (IDS-31, LAX half).
- Tests: `root-error-pages.test.tsx:50-62` asserts the order `refresh` then `reset`, and
  `:70-82` asserts that the global page reloads. The old `reset`-only assertion is gone.

### Plan 1.3, inline-styled global error: holds

- `global-error.tsx` imports no `globals.css`, no `next/font` and no Tailwind-dependent kit
  component. Its styles are a `<style>` block in its own `<head>` (`GLOBAL_ERROR_CSS`, `:63-108`)
  carrying the staff token values, with dark values under `prefers-color-scheme: dark`, and the kit
  `ErrorState` and `StaffButton` metrics. `LaxIllustration` is inline SVG, sized by `.ge-art`.
- The page keeps `lang="en-GB"`, `noindex`, one `<main>`, `role="alert"`, an `h1`, and hides the
  error message and digest. A test checks the inline CSS for light and dark.
- No literal transition (`a810407e`), so `motion-staff.test.ts` passes.

### Non-blocking items: fixed

- `returnTo` keeps the query: `useRootErrorRecovery` reads `location.pathname + location.search`
  after mount, through `safeReturnTo` (`root-error-panel.client.tsx:28-38`). Tested with
  `/orders?status=open&page=2`.
- `app/error.tsx` sets the tab title "LAX Admin could not load".

### New defects

None blocking. Two small points:

- `next build` on the PR (and on the PR merged with `main`) now prints one "Compiled with
  warnings: Critical dependency: the request of a dependency is an expression", with the import trace
  `@sentry/nextjs` server build -> `root-error-panel.client.tsx` -> `app/global-error.tsx`. `main` builds
  with no warnings. The PR adds the first `@sentry/nextjs` import in a shop-admin component, and
  that pulls the Sentry and OpenTelemetry server build into the SSR pass. It is the usual benign
  Sentry warning and the build passes, but a clean build log is nicer. Accept it, or report through a
  small client-only helper.
- Out of scope, as before: `app/(staff)/error.tsx:19` still retries with `reset()` alone.

### Commands run

| Command | Result |
| --- | --- |
| shop-admin `vitest run --maxWorkers=2` (PR head) | pass: 182 files, 1983 tests |
| shop-admin `tsc --noEmit` (PR head) | pass |
| shop-admin `biome check` (PR head) | pass |
| `git merge-tree --write-tree origin/main pr1584` | clean |
| Merged tree (PR + `main`): shop-admin `tsc --noEmit`, `vitest run --maxWorkers=2 src/app` | pass: 10 files, 80 tests |
| Merged tree: `turbo run build --filter=@auction/shop-admin` (`next build`) | pass, with the one warning above (`main` alone: no warning) |

## Fixes after final recheck

Fix commits on `fix/shop-admin-root-error`: `8a0e3ad0` (fix), `df16c02a` (merge of `origin/main`).

- **CI static-checks failed: `scripts/check-ui-guardrails.mjs` "app/global-error.tsx: raw <button>"** → `8a0e3ad0`. `app/global-error.tsx` now follows the Bid web pattern (`apps/web` `global-error.tsx` + `components/app/global-error-shell.tsx`): it imports the app's `globals.css` and the Montserrat/Outfit fonts, sets `staffThemeHtmlAttributes("system")`, and renders the new `components/root-error/global-error-shell.client.tsx`. The shell draws the kit `ErrorState` with `Button` from `@auction/ui/components/button` (`default` and `outline`, 36px), so there are no raw controls and no inline `<style>` block. "Try again" still calls `window.location.reload()`; "Sign in again" still keeps the path and query via `useRootErrorRecovery`. The PR body now records this as following the Bid web pattern for consistency instead of the plan's fully inline styles.
- Test `root-error-pages.test.tsx`: the inline-CSS test is replaced by one that checks the global page uses the kit Button; `./fonts` and `./globals.css` are mocked (next/font only runs under the Next compiler). The reload and refresh-then-reset tests are unchanged and pass.
- Checked on a production build (`next start`) with a temporary, uncommitted throw in `app/layout.tsx`: the global page renders the card in light, dark (device setting) and 375px, no horizontal overflow, and "Try again" issues a new document request. Screenshots not committed.
- Not changed: the benign Sentry "Critical dependency" build warning, and `app/(staff)/error.tsx` (out of scope).

Checks after merging `origin/main`: `node scripts/check-ui-guardrails.mjs` ok; shop-admin `vitest run --maxWorkers=2` 182 files / 1983 tests pass (before merge; `src/app` 10 files / 80 tests after merge); `biome check .` clean; `tsc --noEmit` clean; `next build` passes.

## Fixes after CI

CI static-checks failed on the staff legacy shell guard: `global-error-shell.client.tsx` imported `Button` from `@auction/ui`.

- `GlobalErrorShell` now uses only `@auction/staff-ui`: `ErrorState` with `StaffButton` (primary "Try again", secondary `asChild` link "Sign in again"), the same buttons as `app/error.tsx`. No raw controls.
- "Try again" still calls `window.location.reload()`. `app/global-error.tsx` still imports `./globals.css` and the fonts; only its doc comment changed.
- Test: the global error page's buttons now have to carry the same classes as `app/error.tsx`'s StaffButtons. It replaces the `@auction/ui` `bg-primary` check.
- Merged origin/main in (the branch was 2 commits behind).
- Checks run locally: every static-checks step (biome, ui-guardrails, staff-legacy-shell and the other staff/web guards, datetime, deps, layers, ci:* reports, and the rest), all pass. Shop-admin vitest (--maxWorkers=2) passes: 182 files, 1983 tests. Lint, typecheck and `next build` pass. Gitleaks was not run locally.
- Screenshots in light, dark and at 375px (scrollWidth 375, no horizontal scroll). Not committed.

Commit: a5a628e5 on `fix/shop-admin-root-error`.
