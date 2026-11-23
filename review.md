Verdict: SHIP

# Review: #1638 feat(marketing-ui): one legal-document name map, and LegalDocument dates and sentence-case headings (IDS-40, IDS-41)

Reviewed head `fa0de8bd` against `main` (`e6d97e6c`, up to date). Plan: phase-4 fix plan §2.4, PR 3. Audit rows: IDS-40, IDS-41.

## Scope and plan fit

- **One name map.** `LEGAL_DOCUMENT_NAMES` / `legalDocumentNamesFor(product)` in `packages/marketing-ui/src/legal/legal-document-names.ts` is keyed by operator (`LegalEntityId`). It feeds the footer column, the London Art Exchange policy labels and the essential-cookies dialog. That is IDS-40's "name each document once per operator".
- **Names.**
  - "Terms" and "Privacy notice" follow the audit.
  - Keeping "Cookie policy" for Bid and "Cookie notice" for London Art Exchange is justified: each is the title that operator publishes, and renaming one would rename a legal document.
- **Dates and headings.**
  - `LegalDocument` takes an ISO date and renders "Last updated 9 Nov 2026" inside `<time dateTime="2026-11-09">`, through `formatDate` from `@auction/datetime` in UTC. "Effective date" and the `prefix` / `dateLabel` options are gone.
  - Titles are in sentence case, with defined terms ("Terms", "Consumers", "Business Customers") kept capitalised. That is IDS-41.
- **Untouched.** IDS-39 (Account's choice of documents) is not touched. Bid's own pages stay on the deprecated `{ label }` form until §2.4 PR 4, as planned.

## Verified

- **Removed APIs fully migrated.** Nothing in `apps` or `packages` still uses:
  - `prefix` or `dateLabel` on legal documents
  - `cookiePolicyHref`
  - `FOOTER_LEGAL.cookies`
  - `@auction/identity-contracts` in marketing-ui
- **Footer callers.** All three `buildFooterLegalColumn` callers (Bid, Shop, lax.art) pass the product.
- **Dependencies.**
  - `@auction/datetime` depends only on `date-fns` and `@date-fns/tz`, so there is no cycle or layer inversion. `lint:deps` passes.
  - The lockfile change matches `package.json`: datetime added, identity-contracts removed, `axe-core` added as a devDependency for the new axe test.
  - The `vitest.config.ts` change only drops the unused alias.
- **Accessibility.**
  - `<time>` carries a machine-readable date.
  - There is one `h1`.
  - The new axe test runs wcag2a/aa, 21a/aa and 22aa on `LegalDocument`.
- **Brand rules.** No CSS, font, colour or logo change.
- **E2E specs.** No e2e spec asserts the old lax.art or Shop titles or labels.

## Commands run (at the PR head)

| Check | Result |
|---|---|
| `packages/marketing-ui`: `vitest run --maxWorkers=2` | 720 tests pass |
| `packages/marketing-ui`: `tsc --noEmit` | clean |
| `tsc --noEmit` for `apps/art`, `apps/shop`, `apps/account`, `apps/web` | all clean |
| `apps/art`: `vitest run --maxWorkers=2` | 869 tests pass |
| `apps/shop`: `vitest run --maxWorkers=2` | 804 of 805 pass; see below |
| `apps/web` layout, marketing and `(marketing)` tests | 96 files, 569 pass, 10 skipped |
| `apps/account` `src/server/domain` | 44 files, 417 tests pass |
| `next build` for `apps/art` and `apps/shop` | pass |
| Guardrail lints (10, listed below) | all pass |
| `biome check` on the changed files | clean |
| CI on the head | all checks succeeded, including `build` (all apps), the 8 web vitest shards, `browser-gates`, `art-browser-gates`, `account-browser-gates` and the shop smoke tests |

The 10 guardrail lints: `lint:legal-names`, `lint:client-copy`, `lint:datetime`, `lint:ui-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:web-guardrails`, `lint:deps`, `lint:test-mocks`, `lint:compositor`.

The one Shop failure was `src/app/actions/checkout-return-origin.test.ts` ("account checkout returns to the configured storefront") timing out at 5s. It's unrelated and pre-existing:

| Ref | Duration |
|---|---|
| this PR | 4.63s, 4.67s |
| `main` | 4.73s, 5.27s |

It passes with a longer timeout on both. The test is a cold dynamic import sitting at the 5s limit. Worth a separate fix: raise that test's timeout, or pre-import in `beforeAll`.

## Should-fix (non-blocking; the PR lists most of these as deferred)

1. **New mismatch inside Account.** The Account footer now says "Privacy notice" (through `FOOTER_LEGAL.privacy`), but Account settings still say "Privacy policy" and "Terms of use" (`apps/account/src/server/domain/account-privacy.vm.ts:46-47`). Renaming those two labels is separate from IDS-39's routing decision and could be a one-line follow-up. The PR defers it to §2.4 PR 6. Keep IDS-40 open until it's done.
2. **lax.art consent banner.** It still says "Cookie policy" (`apps/art/src/components/analytics/art-analytics-consent.client.tsx:102`), while the lax.art footer and dialog now say "Cookie notice". Using `legalDocumentNamesFor("art").cookies` there is a small change. The PR defers it to the consent kit (§2.4 PR 5 / IDS-43). Fine, but IDS-40 isn't fully closed by this PR.
3. **Impossible dates pass.** `formatLegalDate` (`packages/marketing-ui/src/legal/legal-date.ts:10-15`) accepts `2026-02-30`. JavaScript rolls it over, so the page would say "2 Mar 2026" while `<time dateTime>` says 2026-02-30. Add a round-trip check (`toISOString().slice(0, 10) === isoDate`) and a test. The risk is low, because the dates are authored constants.

## Nits

- `lastUpdated?: string` accepts any string, and a non-ISO value throws during render. A template-literal type (`` `${number}-${number}-${number}` ``) would catch most mistakes at compile time.
- `legalDocumentNameInSentence` lowercases the first letter unconditionally. That's fine for today's names, but wrong for a future name that starts with a proper noun.
- Shop checkout copy still says "our Terms of sale" (`checkout-terms-notice.tsx`), while the policy menus now say "Terms". It's app copy, listed in the PR's follow-ups.
