Verdict: SHIP

# Review of PR #1625: "Favicons: serve the LAX set and /favicon.ico on every host"

Head: `bc0650e62` (`fix/lax-favicons`), base `main` at `e6d97e6c9`. Independent review: I checked the PR's claims myself instead of relying on its description.

## Summary

The diagnosis holds. LAX Admin's signed-out favicon failure came from the Dockerfile, not from the middleware. `output: "standalone"` leaves `public/` out, and the shop-admin image never copied it back. A request with no file behind it then reached the app router and the staff catch-all. The fix is small and sits in the right layers:

- one `COPY` line each for shop-admin and account
- vendored assets that come from `packages/branding`
- one Hono route for `/favicon.ico` on hosted sign-in

I found no blocking issues. CI was green when I checked: `ci-result` success, plus all 41 check runs, including the art, account and main browser gates and the shop, web and auth docker-images jobs.

## What I verified

### Behaviour on standalone servers (signed out)

I built shop-admin and account with `next build` (standalone). For each app I put together two runner trees that copy exactly what the Dockerfiles copy:

- **PR layout:** standalone, `.next/static` and `public/`
- **`main` layout:** standalone and `.next/static`, with no `public/`

Then I requested every favicon URL with no session.

| Server | `/favicon.ico` | `/favicons/favicon{,-16x16,-32x32,-96x96}.{ico,png}`, `apple-touch-icon.png`, `android-chrome-192x192.png` | `/orders` |
|---|---|---|---|
| LAX Admin, PR layout | 200 `image/x-icon` (5246 B) | all 200, `image/x-icon` / `image/png`, sizes match the branding files | 307 to `/api/auth/login?returnTo=%2Forders` (still guarded) |
| LAX Admin, `main` layout | 500 `text/html` | all 500 `text/html` (falls through to `(staff)/[...rest]`; in deploy that is the 307 to sign-in) | 307 (same) |
| LAX Account, PR layout | 200 `image/x-icon` | all 200 with the correct type | 500 (no env set locally; unrelated) |
| LAX Account, `main` layout | 500 `text/html` | all 500 | 500 |

With a stale session cookie, `/favicons/favicon-32x32.png` still returned 200 `image/png` on both PR-layout servers. The HTML rendered by Account (the error page uses the root layout) carries the five `<link rel="icon"|"apple-touch-icon">` tags, and every one points at a file that now returns 200.

Screenshots of the icons as served, with status and content type for each request. Each uses `deviceScaleFactor` 1. Headless Chromium cannot show a tab-strip favicon, so they render the response bytes instead:

- light: `screenshots/pr1625-favicons-light.png`
- dark: `screenshots/pr1625-favicons-dark.png`
- 375px: `screenshots/pr1625-favicons-375.png`

### Dockerfiles

- The new lines match the working Shop, lax.art and Bid images line for line:
  `COPY --from=builder --chown=node:node /app/apps/<app>/public ./apps/<app>/public`
  The runner `WORKDIR` is `/app`, and `server.js` runs from `apps/<app>/`. That is where Next's standalone server looks for `public/`.
- The builder stage copies the whole `apps/<app>` directory. `.dockerignore` does not exclude `public`, so the source path exists.
- Docker is installed but its daemon is not running in this sandbox, so I did not build an image. The runner-tree emulation above reproduces the image layout exactly, and the conformance test asserts the COPY line.

### Middleware does not intercept favicons

I checked each app's matcher against the favicon paths with `unstable_doesMiddlewareMatch` or by reading the code:

| App | `/favicon.ico` | `/favicons/*` |
|---|---|---|
| shop-admin | skipped | skipped (the PR adds a test) |
| art | skipped (`favicon` prefix) | skipped |
| web (Bid) | skipped (`.*\..*`) | skipped |
| account | skipped (matcher is `/account/:path*` only) | skipped |
| shop | skipped | **runs** (finding 1) |
| event | n/a (nginx `try_files`; Vite copies `public/` to the `dist` root) | n/a |
| hosted auth | `/favicon.ico` route answers 200 `image/x-icon` with the same bytes as `/hosted-auth/favicons/favicon.ico`; at runtime it is read from `packages/auth/dist/hosted-auth/assets/favicons`, which the package build and the Docker image already ship | n/a |

### Assets

- Byte for byte (`cmp`), `apps/{shop,shop-admin,art,account}/public/favicons/*` and `apps/*/public/favicon.ico` match `packages/branding/public/favicons/*`. So does `packages/auth/src/hosted-auth/assets/favicons/*`.
- Bid (`apps/web`) and the event pages keep their own set (IDS-29):
  - their new root `favicon.ico` equals their own `public/favicons/favicon.ico`
  - it differs from the branding file, as intended
  - the PR changes no other file in `apps/web` or `apps/event`
- The lax.art logo is untouched: the PR's only change in `apps/art` is the new `public/favicon.ico`.
- Running `node scripts/vendor/lax-favicons.mjs` on the PR head leaves the tree clean, so the vendored files are exactly what the script produces.

### Test quality (mutation checks on `scripts/ci/verify-lax-favicons.test.mjs`)

Each of these mutations made the conformance test fail, and each was reverted afterwards:

- removing the account Dockerfile `public/` COPY
- appending a byte to `apps/account/public/favicons/favicon-32x32.png`
- deleting `apps/web/public/favicon.ico`
- pointing Bid's layout at a favicon that does not exist

The new tests are at the right layer: a matcher unit test, a layout-to-file check, a Hono request and a repo conformance test. No new E2E.

## Commands run (PR head)

- `pnpm turbo run build --filter=@auction/shop-admin --filter=@auction/account --filter=@auction/auth-app`: 22/22 tasks
- `tsc --noEmit` for shop-admin, account and auth: all exit 0
- vitest (`--maxWorkers=2`):
  - shop-admin `src/middleware.test.ts`: 12/12
  - account `src/app/layout.test.tsx`: 2/2
  - auth `src/container`: 198 passed, 19 skipped (pre-existing)
  - I relied on CI for the full suites
- `pnpm ci:shop-architecture`: all 7 node:test files pass (the new favicon test has 20 subtests)
- Lints, all exit 0: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:test-mocks`, `lint:brand-name`, `lint:datetime`, `lint:web-guardrails`, `lint:legal-names`, `lint:client-copy`
- `biome check` on the changed source files: clean
- Postgres-gated integration tests: not relevant, since the PR touches no DB code

## Findings (none blocking)

1. **Shop's middleware still runs on `/favicons/*`. The new doc says it does not.**
   - The Shop matcher is `/((?!_next/static|_next/image|favicon.ico|health/).*)`, and `unstable_doesMiddlewareMatch` returns `true` for `/favicons/favicon-32x32.png`.
   - Signed out, this is harmless: silent SSO only probes document navigations, so the favicon is served. The PR's "signed out" claim holds for Shop.
   - Signed in, every favicon request makes a `/me` round trip to shop-identity.
   - If `/me` answers `tokenUpgradeRequired`, the favicon request is redirected to `/auth/upgrade`. `isBackgroundAuthRequest` only exempts prefetch and RSC requests, not image subresources. The tab icon is then missing until the upgrade completes.
   - The behaviour predates this PR. But `docs/ui/favicons.md` states that "Each app's matcher excludes `favicon.ico` and the `favicons/` prefix", which is untrue for Shop.
   - Suggested follow-up: add `favicons/` to the Shop matcher, as shop-admin does, with a matching `middleware.test.ts`. Or reword the doc.

2. **CI never builds the shop-admin or account image.**
   - The PR's `docker-images` matrix covers shop-identity, shop-api, auth, web and shop only.
   - The new COPY lines are guarded by a regex test plus my layout emulation, not by a real image build. The paths are identical to the working Shop, art and Bid images, so the risk is low.
   - A post-merge check of `/favicons/favicon-32x32.png` on staging LAX Admin and Account, signed out, would close this.

3. **The app list now appears in three places.**
   - `BRANDING_APPS` in the test, plus `rootIcoApps` and `targets` in `scripts/vendor/lax-favicons.mjs`.
   - The conformance test fails if an app is missing, so drift gets caught. One exported list would still be tidier. Nit.

4. **Dark tab strips (pre-existing, out of scope).**
   - The branding `favicon-*.png` marks are dark strokes on a transparent background, and they have low contrast on a dark browser tab strip (see the dark screenshot).
   - The PR correctly does not redraw icons. Raise this only if design wants a dark-mode variant.

## Clean code / SOLID

- **Single source of truth:** `packages/branding` stays the source of truth, and apps only consume it.
- **Auth route:** the new route reuses `readHostedFaviconBytes` and `hostedFaviconContentType` instead of a second reader.
- **Comments:** short and explain why.
- **No new abstractions.**
- **Fix plan doc:** the edit to the audit fix plan removes only the three items this PR fixes and keeps "staff top bar has no LAX mark".

I found no regressions: page routes keep their auth behaviour (`/orders` still 307s to sign-in), and Bid and event icons are unchanged.
