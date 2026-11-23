# Favicons

Source of truth: `packages/branding/public/favicons` (the LAX set vendored from thelax.art
`/images/f-icons`). `packages/branding/src/favicons.ts` owns the asset list and the
`laxFaviconMetadataIcons()` head links; `LAX_FAVICON_ASSET_NAMES` is the list every surface must
ship.

`node scripts/vendor/lax-favicons.mjs` copies the set into each deploy surface. Run it after any
change to the branding assets and commit the result — nothing copies them at build time.

## What every host serves

| Host | Head links | Files |
|------|-----------|-------|
| LAX Shop (`apps/shop`) | `laxFaviconMetadataIcons()` | `public/favicons/*`, `public/favicon.ico` |
| LAX Admin (`apps/shop-admin`) | `laxFaviconMetadataIcons()` | `public/favicons/*`, `public/favicon.ico` |
| lax.art (`apps/art`) | `laxFaviconMetadataIcons()` | `public/favicons/*`, `public/favicon.ico` |
| LAX Account (`apps/account`) | `laxFaviconMetadataIcons()` | `public/favicons/*`, `public/favicon.ico` |
| LAX Bid (`apps/web`) | own set in `app/layout.tsx` (IDS-29) | `public/favicons/*`, `public/favicon.ico` |
| Event pages (`apps/event`) | `index.html` link tags | `public/favicons/*`, `public/favicon.ico` |
| Hosted sign-in (`apps/auth`) | `hostedFaviconLinkTags()` under `/hosted-auth/favicons` | served from `packages/auth` assets, plus a `/favicon.ico` route |

`/favicon.ico` is requested by browsers and crawlers without a head link, so every host answers it:
the Next apps from `public/favicon.ico`, hosted auth from a route in
`apps/auth/src/container/mount-hosted-auth-assets.ts`.

## Two things that break it

- **Middleware.** A matcher that guards everything sends a signed-out favicon request to sign-in.
  Each app's matcher excludes `favicon.ico` and the `favicons/` prefix; `apps/shop-admin/src/middleware.test.ts`
  asserts it with Next's `unstable_doesMiddlewareMatch`.
- **`output: "standalone"`.** The standalone bundle does **not** include `public/`, so a Dockerfile
  that forgets `COPY --from=builder … /app/apps/<app>/public ./apps/<app>/public` serves no favicon
  files at all: the request falls through to the app router, and in LAX Admin the staff layout
  redirected it to sign-in (307).

`scripts/ci/verify-lax-favicons.test.mjs` (run by `pnpm ci:shop-architecture`) checks the shipped
bytes against `packages/branding`, the head links, the root `favicon.ico` and the Dockerfile copy
for every host.
