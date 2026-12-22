# Marketing switch in Cookie settings (lax bid)

Status: approved 22 Dec 2026 (D1–D4 and Q2 as recommended). Lawyer checks the wording before prod.

## Why

lax bid's tag container has Meta Pixel tags (page view, sign-in, sign-up, bid, contact,
valuation request) and Google Ads tags. These now only fire with advertising consent
(`ad_storage`). But Cookie settings only offers **Analytics**, so nobody can give advertising
consent. Meta and Google Ads currently get no data from consenting visitors.

## What already exists

The Marketing row is already in the code. It is hidden because the build flag is off.

| Piece | Where | State |
| --- | --- | --- |
| Marketing row with its own switch | `components/marketing/consent/consent-dialog.tsx` | shown only when `NEXT_PUBLIC_MARKETING_TAGS=true` |
| "Accept all" also grants marketing when the flag is on | `lib/analytics/consent/categories.ts` | done |
| Consent cookie stores `marketing` | `lib/analytics/consent/cookie.ts` (v1) | done; always `false` today |
| Consent Mode: marketing controls `ad_storage`, `ad_user_data`, `ad_personalization` | `lib/analytics/consent-init-snippet.ts` | done |
| `_lax_attr` attribution cookie set only with marketing consent | cookie policy, attribution sync | done |
| Flag passed to the build | `scripts/ci/web-build-args.sh` | **missing** |

## Gaps to close

1. **GTM loads only when analytics is allowed.** The layout passes
   `analyticsGranted={snapshot.analytics}` to `AnalyticsBootstrap` and `GtmNoscript`. A visitor
   who allows Marketing but not Analytics stores `marketing: true` and nothing ever fires. The
   dialog and its tests treat the two choices as independent, but the cookie policy says
   marketing is "only available when analytics is enabled". The code, the policy and the UI
   disagree.
2. **Conversions need both choices.** `guardConversion()` in `lib/analytics/events.ts` pushes
   sign-up, bid and similar events only when analytics **and** marketing are both allowed.
3. **Turning marketing off does not reload the page.** `persist()` reloads only when analytics
   is turned off. If marketing is turned off while analytics stays on, Meta's script (already
   loaded) keeps running until the next full page load.
4. **Some Google tags have no consent check of their own.** The GA4 Configuration tag is
   Custom HTML. Custom HTML tags ignore Consent Mode unless a required consent type is set on
   the tag. Today it is protected only because GTM loads only with analytics consent. If gap 1
   is fixed as recommended, this tag needs `analytics_storage` required.
5. **The policy pages don't name Meta or Google Ads.** The cookie policy describes Marketing
   in general terms. The third-party section names only Google. The privacy notice should list
   Meta as a recipient.

## Decisions (recommended option first)

### D1. Are the two switches independent?

- **A (recommended): independent.** Each switch means exactly what it says, which is what ICO
  guidance expects: consent must be specific to each purpose. GTM loads when either choice is
  on. Each tag in GTM is gated by its own consent type: `analytics_storage` for GA4,
  `ad_storage` for Meta and Google Ads.
- B: Marketing needs Analytics. The Marketing switch is disabled until Analytics is on, and
  turns off with it. Smaller change, but it ties two unrelated purposes together.

### D2. Do existing visitors get asked again?

Visitors who chose before the switch existed have `marketing: false` saved.

- **A (recommended): ask once, only those who allowed analytics.** Show the banner one more
  time, with an extra line: "We've added a choice for advertising cookies." Visitors who
  rejected everything are not asked again, and nobody is switched on silently. The check is
  done by the consent timestamp (`ts`) being before the launch date, so no cookie version bump
  is needed.
- B: don't ask anyone again. New visitors only; others can change it from the footer.
- C: ask everyone again.

### D3. Wording

Banner sentence, replacing "Essential cookies keep lax bid running; analytics cookies need
your permission.":

> Essential cookies keep lax bid running. Analytics and advertising cookies need your
> permission.

Marketing row in Cookie settings (same `ConsentCategoryRow` as Analytics, with a
"See the cookies" link):

> **Marketing**
> Show our adverts on other sites and see which ones work. Meta (Facebook, Instagram) and
> Google Ads; cookies last up to 90 days.

Reasons: names the companies like the Analytics row does; states how long the cookies last
(Meta `_fbp` and Google Ads `_gcl_au` both last 90 days); no "personalised experiences"
vagueness.

### D4. Where it applies

lax bid only (GTM-W6K4N67Z holds the Meta and Google Ads tags). lax shop and lax art keep the
flag off until they have advertising tags. The flag is set per environment: test first, prod
at the next release.

## Build plan (after approval)

**PR 1: app, one PR.**
- Pass `NEXT_PUBLIC_MARKETING_TAGS` through `web-build-args.sh` from a repo variable, set for
  test and prod. Default `false`.
- Load GTM when analytics **or** marketing is allowed. This covers `AnalyticsBootstrap`,
  `GtmNoscript`, `ConsentInit`, `AnalyticsPageView` and the client checks that read
  `snapshot.analytics` to decide whether GTM is present.
- Event pushes: GA4 events need analytics; conversion events (sign-up, login, wishlist, bid,
  checkout, purchase) need marketing, because they are advertising conversions. GTM's
  per-tag consent then decides which tags fire.
- Turning **either** choice off after GTM loaded runs the existing teardown and reloads the
  page. Turning marketing off also clears `_fbp`, `_fbc` and `_gcl_*`.
- New wording (D3); the ask-again banner (D2-A) with its launch date in one constant.
- Cookie policy: a Marketing section naming Meta and Google Ads, their cookies and durations,
  and an update to "only available when analytics is enabled". Privacy notice: Meta as a
  recipient. Both go to the lawyer for a wording check before prod.
- Check that CSP allows `connect.facebook.net` and `www.facebook.com` in enforce mode.
- Tests for each combination: none, analytics only, marketing only, both, and withdrawal of
  each.
- Screenshots: banner and dialog in light and dark, at 375 px and desktop, including the
  ask-again state.

**GTM change: before PR 1 reaches prod.**
- GA4 Configuration (Custom HTML): require `analytics_storage`.
- Check every GA4 and Google Ads tag's built-in consent. Publish with a version name and
  check on test.

**Check on test:** each of the five consent states, in the browser's network panel:
- analytics only: no Facebook requests;
- marketing only: no GA4 collect requests;
- both: everything fires.

## Open questions for the owner

- Q1: Approve D1–D4 as recommended?
- Q2: Should Google Ads cookieless pings (sent today with advertising consent denied) stay on?
  Google calls this "advanced" Consent Mode. Some UK and EU regulators question it. The
  alternative, "basic" mode, sends nothing until consent and is the safer choice.
  Recommended: basic.
- Q3: The lawyer checks the new cookie policy and privacy notice wording before prod.
