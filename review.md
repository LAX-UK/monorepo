Verdict: FIX FIRST

# Review of PR #1578: host-aware thelax.art → lax.art redirects (apps/art)

Reviewed head `663d60c9` against `main` (`5af55edf`). The PR branch was not changed.

## Summary

The code is correct. The redirect fires only when the public host is `thelax.art` or
`www.thelax.art`, it is permanent (301), it takes one hop, the lookup is a `Map`, and the data
file regenerates byte-for-byte. All tests, lint, tsc and the production build pass.

The block is the new runbook. If it is followed as written, its verification gate cannot pass,
and the existing apex edge rule leaves a two-hop chain on `thelax.art`. These are docs-only fixes.

## Checks run

| Check | Result |
| --- | --- |
| `pnpm --filter @auction/art test` (after building workspace deps) | pass, 113 files / 866 tests (`thelax-art-redirects.test.ts`: 12) |
| `pnpm --filter @auction/art lint` (biome) | pass |
| `pnpm --filter @auction/art typecheck` | pass |
| `pnpm --filter @auction/art build` | pass, middleware 84.3 kB, `/prerendered/home` still static (5m / 1y) |
| `pnpm ci:seo-migration` | pass |
| `node scripts/seo/build-thelax-art-redirects.mjs` regenerate vs committed JSON | identical |
| Live middleware (`next dev`, `LAX_ART_PUBLIC_URL=https://lax.art`), curl with Host headers | see below |

Live results:

- `thelax.art` and `www.thelax.art` (also via `X-Forwarded-Host`) answer 301:
  - `/collection/4-utopia.html` → `https://lax.art/artworks/4-utopia`
  - `/About-Us?utm_source=x&page=2` → `/collector-hub/about-us?utm_source=x`
  - `/prints` → Shop `/artworks` (one hop)
  - `/prev-auction` → `https://lax.bid/archive`
  - `/glossary?word=A&order=1` → `/collector-hub/glossary`
  - `/site-map` → `/`
  - `/artworks?medium=oil` → same path and query
  - `/?p=12` → `/`
- `lax.art`, `test.thelax.art`, `*.ondigitalocean.app` and `localhost` are untouched:
  - `/artworks?medium=oil` and `/?p=12` → 200
  - `/site-map` → 404
- The gate works: when `LAX_ART_PUBLIC_URL` is a thelax.art host, nothing redirects (unit test).
- `next start` on the built output answered 500 for every request, because the edge middleware
  could not see `LAX_BID_PUBLIC_URL` locally (`apps/art/src/env.server.ts:57`). This happens on
  `main` too and is unrelated to this PR, so the live check above used `next dev`.

## Blocking findings

### B1. The runbook's verification gate cannot pass

`docs/runbooks/thelax-art-seo-migration.md:122` is Launch step 2, which says "fix any failure
before step 3" (Change of Address). It has two problems.

1. **The command crashes.** `pnpm seo:verify-legacy-redirects -- --base-url …` passes the literal
   `--` to the script. `parseArgs` then treats every flag as positional and throws
   `ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL` (reproduced). The form without `--` works.
2. **Even fixed, it reports failures that are not real.** The script
   (`scripts/seo/verify-legacy-redirects.mjs`, `scripts/seo/lib/legacy-redirect-verify.mjs:35-42,
   78-86`) builds its expectations from `legacy-redirects.json`, not from the new data file.
   - For `/`, `/paintings`, `/sculptures` and `/site-map` it expects a 200 served in place.
   - After the move, `www.thelax.art` answers 301 for all four, so the run reports 4 failures.
   - Either step 3 is blocked, or someone "fixes" correct redirects.
   - Nothing checks the 1,007 rows of `thelax-art-redirects.json` against production.

Fix: drop the `--`. Then either teach the verifier a host-move mode that reads
`thelax-art-redirects.json`, where every row must be a 301 to its `to` (`/` included), or list
these four paths as expected exceptions in the runbook.

### B2. The apex `thelax.art → www.thelax.art` edge rule is not retired, so apex URLs chain

The Cloudflare rule `thelax.art zone: apex → www` is in
`docs/runbooks/lax-art-production-launch.md:74`. It was enabled at the first cutover
(`docs/runbooks/thelax-seo-migration.md:237`).

The new runbook (`docs/runbooks/thelax-art-seo-migration.md:109-112`) only says to remove the
`lax.art → www.thelax.art` rule. It then says to keep `thelax.art` pointed at the app "or an edge
rule that forwards the full path". That wording endorses keeping the existing apex rule.

With that rule live:

- `https://thelax.art/about-us` → 301 `https://www.thelax.art/about-us` → 301
  `https://lax.art/collector-hub/about-us`. That is two hops, which breaks the "one hop"
  requirement.
- The app's own apex handling is never reached.
- The runbook's own spot-check (`:119`) fails, with no instruction on how to fix it.

Fix: in the Cutover prerequisites, say to delete the apex → www rule, or repoint it straight to
`https://lax.art` with the path and query kept, in the same change that removes the lax.art-zone
rule.

## Non-blocking findings

- **N1. `www.lax.art` has nowhere to go.** The lax.art-zone rule being removed
  (`docs/runbooks/lax-art-production-launch.md:89`, the `{"lax.art" "www.lax.art"}` rule) also
  covers `www.lax.art`. Once it is gone, nothing redirects `www.lax.art` to `lax.art`.
  `www.lax.art` is not in `ART_PRODUCTION_HOSTS` (`apps/art/src/lib/seo/art-indexing.ts:5`), so it
  would at best serve noindexed duplicates. Add a `www.lax.art → lax.art` 301 to the runbook
  (`docs/runbooks/thelax-art-seo-migration.md:109`).
- **N2. Trailing-slash variants take two hops.** Next's built-in trailing-slash 308 runs before
  middleware. Observed: `thelax.art/about-us/` → 308 `/about-us` → 301 lax.art. So the
  `stripTrailingSlash` at `apps/art/src/lib/seo/thelax-art-redirects.ts:57` is unreachable for
  real requests. The old site's inventory has no trailing-slash URLs, so the impact is limited to
  hand-typed or external links. Set `skipTrailingSlashRedirect: true` (and normalise in
  middleware), or accept this and say so in the runbook (`:24`).
- **N3. The 26 query-keyed rows are dead data.** `apps/art/src/lib/seo/thelax-art-redirects.ts:46`
  skips every `from` containing `?`, so the `/glossary?word=…` rows are never read. The plain
  `/glossary` row gives the same result, so behaviour is correct. However, the rows and the
  runbook's "A URL listed in the data file" (`:23`) suggest the query is matched. Either match on
  path only and document it, or drop the rows.
- **N4. Small cost on every request.** `loadArtStorefrontBaseUrl()` (a zod env parse) now runs on
  every request before the host check (`apps/art/src/middleware.ts:30`), and again at `:33` on a
  hit. It is cheap, but passing a lazy getter, as `resolveLegacyRedirect` already does, keeps the
  non-thelax path to one `Set.has`.
- **N5. "Single source" really means two committed files.** `thelax-art-redirects.json`
  duplicates the 976 mappings in `legacy-redirects.json`. The resolver also falls back to the
  legacy map for `/uds/` media. Edits go to the legacy map and are then regenerated. Drift is
  caught by the "agrees with the legacy redirect map" test and by regeneration, so this is
  acceptable, but the runbook should say plainly that `legacy-redirects.json` is the editable
  source.
- **N6. The `legacy-sitemap.xml` step has no purpose after the move.**
  `docs/runbooks/thelax-art-seo-migration.md:144` asks for `https://lax.art/legacy-sitemap.xml`
  to be submitted "so Google recrawls them and sees the redirects". After the move, that sitemap
  is built from `LAX_ART_PUBLIC_URL`, so it lists `lax.art/collection/*.html` paths, not the
  thelax.art URLs that carry the equity. It is harmless, but the stated purpose does not apply.
  Keep the old property's sitemaps instead (already step 3).

## Checklist

| Requirement | Status |
| --- | --- |
| Only `thelax.art` / `www.thelax.art` (no lax.art, test, preview, localhost) | OK. Unit tests plus live curl; port and case normalised; self-redirect gate |
| Permanent | OK, 301 |
| One data file | OK, with caveat N5 |
| No chains, loops or 404 targets | Code OK: the test checks every row on both hosts and follows retired routes. Ops chain on the apex, B2 |
| Spot-check of 20 targets against the route tree | OK. 20 seeded-random rows checked: `/artworks/[slug]`, `/artists/[slug]`, `/stories/[slug]`, `/collector-hub/[slug]`, `/` all exist. Every row's `to` matches a pattern in `src/app` (0 unmatched). The 11 `/legal/*` targets and 14 `/collector-hub/*` page targets are the same slugs `legacy-redirects.json` already serves on www.thelax.art |
| Query strings | OK. Mapped rows keep only `utm_*`/`gclid`; unmapped paths keep the full query; `/?p=N` → `/` |
| Trailing slash and case | Case OK; trailing slash works but takes two hops (N2) |
| No-equivalent rows go to the nearest section | OK: 23 → `/artworks`, only `/site-map` → `/` (test-enforced) |
| WordPress artefacts | The old site was a custom CMS (`.html`, `/uds/` media), not WordPress. The inventory has no `wp-content`, feed, `?p=`, `/page/N`, tag or category URLs. `/uds/` uses the legacy media map; `/wp-*` noise lands on a lax.art 404, as the runbook documents. Deliberate and acceptable |
| O(1) lookup, middleware chain, caching, home prerender | OK. `Map`/`Set` built once; the redirect is the first rule and other hosts fall through unchanged; `/prerendered/home` still static; N4 is minor |
| No personal data | OK. Public page titles only (artist names as published); no emails or phone numbers |
| Runbook correct and complete | Not yet: B1, B2, N1 |

## Fixes after review

All fixes are in commit `74601ce7` on `feat/thelax-art-redirects`. Checks after the fix: apps/art
test (113 files / 867 tests), lint, typecheck and build pass; `pnpm ci:seo-migration` passes
(23 tests); the regenerated data file is identical to the committed one.

| Finding | Change |
| --- | --- |
| B1.1 `--` crashes `parseArgs` | The script drops literal `--` arguments (`stripArgSeparators`), and the runbook no longer uses `--`. Test: `ignores the \`--\` that pnpm passes through`. |
| B1.2 Verifier reads `legacy-redirects.json` | Added `--mode host-move` (`buildHostMoveTargets`, `expectedHostMoveTarget`). It checks every row of `thelax-art-redirects.json`, plus the gold list: each row must be one 301 to its own `to` on `--canonical-origin`, and that includes `/`, `/paintings`, `/sculptures` and `/site-map`. Destinations are fetched from lax.art, or from `--destination-base-url` with the lax.art Host header. New `pnpm seo:verify-thelax-art-redirects` uses the defaults www.thelax.art → lax.art. Launch step 2 and the weekly monitoring row now use it, and step 2 also runs it on the apex. Tests cover: row expectations, path-only gold resolution, query handling, rejecting a hop that stays on thelax.art, and the committed file (every row is a redirect). Smoke-tested the CLI against a mock origin: 1007/1007 pass. |
| B2 Apex → www chain | Cutover prerequisites now say to delete the `thelax.art → www.thelax.art` rule in the same Cloudflare change and point the apex at the `art` app. They also say why not to just repoint the rule: it still takes 2 hops, and `/site-map` would 404. Spot-check step 1 says what to do if the apex still answers with www. `lax-art-production-launch.md` notes that both edge rules are retired at the move. |
| N1 `www.lax.art` | Added a `www.lax.art → https://lax.art` 301 (path and query kept) to the cutover prerequisites. |
| N2 Trailing slash takes two hops | Documented and accepted in the runbook. `skipTrailingSlashRedirect` would change behaviour for the whole app, so it was not set. |
| N3 Query-keyed rows | The runbook and resolver doc now say that matching is on the path only, and that `?word=` rows record the sitemap URLs and resolve through `/glossary`. The verifier still requests each of those rows with its query. |
| N4 Env parse on every request | The resolver takes a lazy `() => URL`. The middleware memoises it, so other hosts skip the env parse. Test: `reads the lax.art base URL only for thelax.art requests`. |
| N5 "Single source" | The runbook table now says "what the app serves" and names `legacy-redirects.json` as the editable source. |
| N6 `legacy-sitemap.xml` | The runbook now says not to submit `lax.art/legacy-sitemap.xml` and to keep the old property's sitemaps instead. The robots and three-month steps are updated to match. |

## Final recheck

Verdict: SHIP

Rechecked PR head `74601ce7` against `main` `f391b695` on 2026-11-22. The PR branch was not changed.
I found no remaining blocking findings.

### Earlier findings: fixed (verified, not only claimed)

**B1.1 (`--` crashes `parseArgs`) is fixed.**
- `stripArgSeparators` is applied to `process.argv`.
- I reproduced the runbook form, `pnpm seo:verify-thelax-art-redirects -- --base-url … --host …`, and
  it runs. The unit test covers it.

**B1.2 (the gate cannot pass) is fixed.** `--mode host-move` reads `thelax-art-redirects.json`. Every
row, including `/`, `/paintings`, `/sculptures` and `/site-map`, must answer one 301 to its own `to`
on `https://lax.art`.

Live run against `next dev` (`LAX_ART_PUBLIC_URL=https://lax.art`):

| Host | Result |
| --- | --- |
| `www.thelax.art` | 1007/1007 pass |
| `thelax.art` (apex) | 1007/1007 pass |

The "parity gaps 83" line is informational: generic and many-to-one destinations, not failures.

The verifier's expectations match the middleware:
- `/prints` gives one hop to Shop `/artworks`, through `PAGES_MOVED_TO_ANOTHER_PRODUCT` and
  `followRetiredArtRoute`.
- `/paintings` gives a 301 to `lax.art/paintings`, which answers 200.
- `/site-map` gives `lax.art/`.
- `/glossary?word=A&order=1` gives `/collector-hub/glossary`, with the query dropped.

**B2 (apex chain) is fixed.**
- The runbook (`docs/runbooks/thelax-art-seo-migration.md:128-130`) deletes the apex
  `thelax.art → www.thelax.art` rule in the same change and points the apex at the app.
- The spot-check says what to do if the apex still answers with `www` (`:144`).
- The apex verifier run is in step 2 (`:151-152`).

**N1–N6 are fixed as described.**
- `www.lax.art → lax.art` 301.
- The trailing-slash cost is documented.
- Path-only matching is documented.
- The lazy, memoised base URL: the middleware reads the env only for thelax.art requests, and the
  test covers it.
- `legacy-redirects.json` is named as the editable source.
- `legacy-sitemap.xml` is no longer submitted.

### Decided rules still hold

**Host-only redirects.** Only `thelax.art` and `www.thelax.art` redirect. Live checks:
- `lax.art/` answers 200, and so does `lax.art/paintings`. `lax.art/site-map` answers 404, as on `main`.
- The self-redirect gate holds: nothing redirects while the public URL is a thelax.art host (unit test).
- `lax.art/about-us` answers 301. That is the existing legacy map on `main`, not this layer.

**One data file.** `apps/art/src/lib/seo/thelax-art-redirects.json`. Regenerating it with
`build-thelax-art-redirects.mjs` and then `biome format` gives a byte-identical file.

**The runbook verification gate works.** See B1 above.

**No chains.**
- Every row is a single 301 to a final URL, on both hosts.
- The data-file test checks that no target redirects again.
- The apex edge rule is retired.
- The trailing-slash two-hop case is accepted and documented (N2).

### New defects in the fixes

I found none. The new middleware branch (`if (hostMove && artBaseUrl)`) is safe:
- `artBaseUrl` is always set when `hostMove` is non-null, because the resolver loads it before
  returning.
- Other hosts pay one `Set.has`.

### Commands run (PR head)

| Command | Result |
| --- | --- |
| `pnpm --filter @auction/art exec vitest run --maxWorkers=2` | pass: 113 files, 867 tests |
| `pnpm --filter @auction/art lint` (biome) | pass |
| `pnpm --filter @auction/art typecheck` | pass |
| `pnpm --filter @auction/art build` | pass: middleware 83.7 kB, `/prerendered/home` still static (5m / 1y) |
| `pnpm ci:seo-migration` | pass: 23 tests |
| `biome check scripts/seo package.json` | pass |
| `node scripts/check-layers.mjs` | pass |
| `seo:verify-thelax-art-redirects` (full) against local `next dev`, both hosts | 1007/1007 pass on each |

No DB tests were needed: the PR has no persistence code or migrations.
