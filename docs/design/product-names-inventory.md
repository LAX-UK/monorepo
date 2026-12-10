# Product names: inventory appendix

Generated from `origin/main` at the commit named in [product-names.md](product-names.md). Every occurrence of a LAX product name in a domain style (`lax.bid`, `lax.art`, `shop.lax.art`, `account.lax.bid`) or as a capitalised name (`LAX Bid`, `LAX Shop`, `LAX Art`, `LAX Account`). Comment lines are counted in the main doc but not listed here.

Where a listed line spells the all-caps wordmark, it is written `LAX[.]BID` here so the brand-name lint does not flag this file.

Kinds: **domain-name** = a domain written as a product name (changes); **case** = a capitalised product name (changes to lower case); **address** = a real URL, host or email address (stays); **identifier** = a storage key, host set or social handle (stays); **related** = LAX Admin / LAX Auctions / LAX Shop Admin (see question Q2).


## A1. Family bar, header, footer and product doors (37 occurrences)


**`apps/account/src/components/shell/account-bottom-tab-bar.client.tsx`**

- L41 · case · `ariaLabel="LAX Account shortcuts"`

**`apps/account/src/server/domain/account-products.vm.ts`**

- L22 · domain-name · `["art", "lax.art", "Discover original art.", config.laxArtPublicUrl],`
- L23 · case · `["shop", "LAX Shop", "Browse signed and limited editions.", config.shopPublicUrl],`
- L24 · case · `["bid", "LAX Bid", "Find your next lot.", config.bidPublicUrl],`

**`apps/art/src/components/header/art-header.client.tsx`**

- L139 · domain-name · `aria-label="lax.art home"`

**`apps/art/src/components/header/art-phone-menu.tsx`**

- L45 · domain-name · `aria-label="lax.art home"`

**`apps/art/src/components/layout/art-footer.tsx`**

- L24 · domain-name · `<Link href="/" className={cn("inline-flex", FOCUS_RING)} aria-label="lax.art home">`

**`apps/art/src/lib/product-doors/art-product-doors.vm.ts`**

- L31 · case · `actionLabel: "Visit LAX Shop",`
- L38 · case · `actionLabel: "Visit LAX Bid",`

**`apps/shop/src/components/footer/shop-footer.tsx`**

- L62 · case · `<Link href="/" className={cn("inline-flex", FOCUS_RING)} aria-label="LAX Shop home">`

**`apps/shop/src/components/header/shop-header.client.tsx`**

- L106 · case · `aria-label="LAX Shop home"`

**`apps/shop/src/lib/ecosystem/shop-header-nav.server.ts`**

- L31 · related · `// The placement is curated in LAX Admin and may be empty; fall back to artists by name.`

**`apps/shop/src/lib/shop-footer.vm.ts`**

- L38 · case · `{ label: "LAX Account", href: laxAccountUrl() },`

**`apps/web/src/components/layout/account-switcher/account-switcher-sheet.tsx`**

- L28 · case · `<span className="flex-1">LAX Account</span>`
- L32 · case · `<span className="sr-only"> (opens LAX Account)</span>`

**`apps/web/src/components/layout/account-switcher/accounts-unavailable.tsx`**

- L26 · case · `"I can’t load my accounts on LAX Bid",`

**`apps/web/src/components/layout/bid-bottom-tab-bar.tsx`**

- L56 · case · `ariaLabel="LAX Bid shortcuts"`

**`apps/web/src/components/layout/bid-header-lockup.tsx`**

- L17 · case · `aria-label="LAX Bid home"`

**`apps/web/src/components/layout/footer-account-links.ts`**

- L32 · case · `: [{ href: laxAccountHomeUrl(), label: "LAX Account" }];`

**`apps/web/src/components/layout/site-footer.tsx`**

- L36 · case · `<Link href="/" className={cn("inline-flex", FOCUS_RING)} aria-label="LAX Bid home">`

**`apps/web/src/components/task/task-route-header.tsx`**

- L23 · related · `* LAX Auctions pages are a hand-off from the white-label site, so their way back is that site:`

**`apps/web/src/lib/http/security-headers.ts`**

- L75 · address · `'connect-src 'self' ${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"} ${process.env.NEXT_PUBLIC_AUTH_URL ?? "http://localhost:3001"} ${process.env.N`

**`apps/web/src/lib/navigation/account-menu-model.ts`**

- L64 · case · `label: "LAX Account",`

**`apps/web/src/lib/navigation/client-nav-model.ts`**

- L259 · case · `label: "LAX Account",`

**`apps/web/src/lib/navigation/switch-confirmation.vm.ts`**

- L41 · case · `const using = current ? 'You're using LAX Bid as ${inSentence(current)}. ' : "";`

**`packages/branding/src/family-names.ts`**

- L11 · domain-name · `art: "lax.art",`
- L12 · case · `shop: "LAX Shop",`
- L13 · domain-name · `bid: "lax.bid",`
- L14 · case · `account: "LAX Account",`

**`packages/lax-ecosystem/src/family-links.ts`**

- L35 · address · `export const DEFAULT_LAX_ACCOUNT_ORIGIN = "https://account.lax.bid";`

**`packages/lax-ecosystem/src/product-directory.ts`**

- L83 · case · `return { ok: false, error: "Invalid LAX Bid public URL" };`
- L86 · case · `return { ok: false, error: "Invalid LAX Shop storefront URL" };`
- L89 · domain-name · `return { ok: false, error: "Invalid lax.art public URL" };`

**`packages/marketing-ui/src/marketing-account-entry.tsx`**

- L62 · domain-name · `const DEFAULT_INTRO = "One LAX Account for lax.art, LAX Shop and LAX Bid";`
- L62 · case · `const DEFAULT_INTRO = "One LAX Account for lax.art, LAX Shop and LAX Bid";`

## A2. Running copy (575 occurrences)


**`apps/account/README.md`**

- L3 · address · `Neutral identity settings portal at 'account.lax.bid' (OIDC client 'lax-account-web').`
- L10 · case · `- '/account/security/delete': Delete your account. Identity asks LAX Bid and shop-api ('/internal/identity/subjects/:id/deletion-eligibility') what the person h`
- L24 · case · `| 'LAX_BID_PUBLIC_URL' | Optional; enables the notification and help links that still live in LAX Bid. |`
- L36 · address · `in development, 'https://account.lax.bid' when unset in a production build). Account links back only`
- L39 · address · `Deploy: DigitalOcean component + DNS 'test-account.lax.bid' / 'account.lax.bid' (see 'auction-infra').`

**`apps/account/src/app/account/portfolio/money/page.tsx`**

- L38 · domain-name · `description="Payments, payouts and refunds across LAX Bid, LAX Shop and lax.art."`
- L38 · case · `description="Payments, payouts and refunds across LAX Bid, LAX Shop and lax.art."`
- L50 · domain-name · `description="Payments, payouts and refunds from LAX Bid, LAX Shop and lax.art appear here."`
- L50 · case · `description="Payments, payouts and refunds from LAX Bid, LAX Shop and lax.art appear here."`

**`apps/account/src/app/account/profile/page.tsx`**

- L49 · domain-name · `description="The name, email, phone number and addresses you use across LAX Bid, LAX Shop and lax.art."`
- L49 · case · `description="The name, email, phone number and addresses you use across LAX Bid, LAX Shop and lax.art."`
- L123 · domain-name · `description="Your delivery and billing addresses, shared by LAX Bid, LAX Shop and lax.art."`
- L123 · case · `description="Your delivery and billing addresses, shared by LAX Bid, LAX Shop and lax.art."`

**`apps/account/src/app/account/selling/payouts/page.tsx`**

- L71 · domain-name · `description="Where LAX pays you for sales on LAX Shop and lax.art, and every payout made or due."`
- L71 · case · `description="Where LAX pays you for sales on LAX Shop and lax.art, and every payout made or due."`

**`apps/account/src/components/address-book.client.tsx`**

- L105 · domain-name · `<ProductText text="You haven't saved an address yet. Saved addresses are offered at checkout in LAX Bid, LAX Shop and lax.art." />`
- L105 · case · `<ProductText text="You haven't saved an address yet. Saved addresses are offered at checkout in LAX Bid, LAX Shop and lax.art." />`

**`apps/account/src/components/home-new-person.tsx`**

- L13 · domain-name · `description="Works you buy on lax.art, LAX Shop and LAX Bid all appear here, with what you paid and their documents."`
- L13 · case · `description="Works you buy on lax.art, LAX Shop and LAX Bid all appear here, with what you paid and their documents."`

**`apps/account/src/components/personal-name-form.client.tsx`**

- L74 · domain-name · `<ProductText text="Your name is shared with LAX Bid, LAX Shop and lax.art." />`
- L74 · case · `<ProductText text="Your name is shared with LAX Bid, LAX Shop and lax.art." />`

**`apps/account/src/components/portfolio-empty-state.tsx`**

- L32 · domain-name · `text="Works you buy on LAX Bid, LAX Shop or lax.art appear here"`
- L32 · case · `text="Works you buy on LAX Bid, LAX Shop or lax.art appear here"`

**`apps/account/src/components/portfolio-money.tsx`**

- L51 · case · `lax_bid: "LAX Bid",`
- L52 · domain-name · `lax_art: "lax.art",`

**`apps/account/src/components/portfolio-overview-cards.tsx`**

- L20 · case · `<ProductName product="bid">LAX Bid</ProductName>, where you can see your role in each.`
- L23 · case · `Open in LAX Bid`

**`apps/account/src/components/product-name.tsx`**

- L48 · case · `["LAX Account", "account"],`
- L49 · case · `["LAX Bid", "bid"],`
- L50 · case · `["LAX Shop", "shop"],`
- L51 · domain-name · `["lax.art", "art"],`

**`apps/account/src/components/selling/selling-application.tsx`**

- L74 · domain-name · `description="Artists apply to be represented by the gallery on lax.art. Your application shows here once you start it."`
- L79 · domain-name · `Apply on lax.art`

**`apps/account/src/components/selling/selling-editions.tsx`**

- L20 · case · `LAX Shop`

**`apps/account/src/components/selling/selling-parts.tsx`**

- L64 · case · `description = "LAX Shop didn't answer in time. Nothing has changed; please try again in a moment.",`

**`apps/account/src/components/shell/account-frame.tsx`**

- L132 · case · `aria-label="LAX Account home"`
- L144 · case · `<EssentialCookiesDialog productName="LAX Account" />`

**`apps/account/src/components/shell/account-menu-sheet.client.tsx`**

- L59 · case · `{viewer.name && viewer.email ? viewer.email : "LAX Account"}`

**`apps/account/src/components/signed-in-devices-section.tsx`**

- L23 · case · `description="Each browser or device signed in to your LAX Account. Sign out any you don't recognise, then change your password."`

**`apps/account/src/lib/step-up-complete.ts`**

- L71 · case · `lead: "You're signed out of LAX Account. Go back to it to sign in again.",`
- L84 · case · `<title>LAX Account</title>`
- L91 · case · `<p><a href="/account">Back to LAX Account</a></p>`

**`apps/account/src/server/config.ts`**

- L31 · address · `(source.NODE_ENV === "production" ? "https://account.lax.bid" : "http://localhost:3040")`

**`apps/account/src/server/domain/account-alerts.vm.ts`**

- L55 · domain-name · `description: "New works by artists you follow on lax.art",`
- L70 · case · `label: "LAX Bid",`
- L74 · case · `{ id: "shop", label: "LAX Shop", source: "shop", topics: ["shop.releases"] },`
- L75 · domain-name · `{ id: "art", label: "lax.art", source: "shop", topics: ["art.followed_artists"] },`
- L111 · case · `link: { href: links.bidSettings, label: "LAX Bid settings" },`

**`apps/account/src/server/domain/account-backup-codes.vm.ts`**

- L54 · case · `"LAX Account backup codes",`

**`apps/account/src/server/domain/account-contact.vm.ts`**

- L72 · case · `body: "We'll delete the number from your LAX Account and email you to let you know. You can add a number again at any time.",`

**`apps/account/src/server/domain/account-deletion.vm.ts`**

- L13 · case · `bid: "LAX Bid",`
- L14 · domain-name · `shop: "LAX Shop and lax.art",`
- L14 · case · `shop: "LAX Shop and lax.art",`
- L99 · domain-name · `"You won't be able to sign in to LAX Bid, LAX Shop or lax.art with this account again.",`
- L99 · case · `"You won't be able to sign in to LAX Bid, LAX Shop or lax.art with this account again.",`

**`apps/account/src/server/domain/account-links.ts`**

- L15 · address · `* Account sign-in runs on lax.bid (auth.lax.bid, account.lax.bid), so Bid's published support`
- L100 · case · `label: "LAX Bid payouts",`
- L107 · domain-name · `label: "lax.art payouts",`
- L121 · case · `label: "LAX Bid admin",`
- L124 · related · `shop: { label: "LAX Shop Admin", href: config.shopAdminUrl ?? null },`

**`apps/account/src/server/domain/account-overview.vm.ts`**

- L38 · case · `displayName: name ?? email ?? "Your LAX Account",`

**`apps/account/src/server/domain/account-passkeys.vm.ts`**

- L115 · domain-name · `}Every other device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art, and we'll email you to confirm. If you signed in a while ago, we'll ask yo`
- L115 · case · `}Every other device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art, and we'll email you to confirm. If you signed in a while ago, we'll ask yo`

**`apps/account/src/server/domain/account-sessions.vm.ts`**

- L114 · domain-name · `body: "That device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art. Whoever is using it will need to sign in again.",`
- L114 · case · `body: "That device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art. Whoever is using it will need to sign in again.",`
- L123 · domain-name · `body: '${plural(count, "other device")} will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art. You'll stay signed in on this device.',`
- L123 · case · `body: '${plural(count, "other device")} will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art. You'll stay signed in on this device.',`

**`apps/account/src/server/domain/account-sign-in-methods.vm.ts`**

- L211 · domain-name · `body: 'You'll no longer be able to sign in to LAX with ${label}. ${left} Every other device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art, an`
- L211 · case · `body: 'You'll no longer be able to sign in to LAX with ${label}. ${left} Every other device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art, an`
- L278 · case · `? 'That ${label} account is already linked to another LAX Account'`
- L279 · case · `: "That account is already linked to another LAX Account",`
- L281 · case · `? 'Each ${label} account can sign in to one LAX Account. Sign in to the other account and remove ${label} there, or link a different ${label} account.'`
- L282 · case · `: "Each Google or Apple account can sign in to one LAX Account. Sign in to the other account and remove it there, or link a different one.",`

**`apps/account/src/server/domain/portfolio-labels.ts`**

- L13 · case · `bid: "LAX Bid",`
- L14 · case · `shop: "LAX Shop",`
- L15 · domain-name · `art: "lax.art",`

**`apps/account/src/server/domain/portfolio-sources.ts`**

- L22 · case · `label: "LAX Bid",`
- L28 · domain-name · `label: "LAX Shop and lax.art",`
- L28 · case · `label: "LAX Shop and lax.art",`

**`apps/account/src/server/domain/selling/selling-access.ts`**

- L81 · case · `editions: "This page is for people LAX has approved to sell editions on LAX Shop.",`

**`apps/account/src/server/domain/selling/selling-application.vm.ts`**

- L80 · domain-name · `return toApply("See it on lax.art", "secondary");`

**`apps/account/src/server/domain/selling/selling-artworks.vm.ts`**

- L11 · case · `shop_order: "LAX Shop",`

**`apps/account/src/server/domain/selling/selling-payouts.vm.ts`**

- L52 · domain-name · `"Add your details and bank account once to be paid for sales on LAX Shop and lax.art. It takes about five minutes.",`
- L52 · case · `"Add your details and bank account once to be paid for sales on LAX Shop and lax.art. It takes about five minutes.",`

**`apps/account/src/server/domain/selling/selling-sales.vm.ts`**

- L7 · case · `direct: "LAX Shop",`
- L9 · domain-name · `original: "lax.art",`

**`apps/account/src/server/domain/sign-in-notice.vm.ts`**

- L22 · case · `message: "Sign in again to keep managing your LAX Account.",`
- L44 · case · `message: "You can't sign in to LAX Account while it is suspended.",`

**`apps/art/scripts/check-prerendered-routes.mjs`**

- L28 · domain-name · `'check-prerendered-routes: ${manifestPath} is missing; run the lax.art build first.',`

**`apps/art/src/app/account/disabled/page.tsx`**

- L17 · domain-name · `description="This LAX account is disabled. You can still browse lax.art while signed out. Contact support if you believe this is a mistake."`

**`apps/art/src/app/alerts/stop/page.tsx`**

- L60 · domain-name · `description={'We will not email ${preview.preview.maskedEmail} about new work on lax.art. You can turn them back on by following an artist again.'}`

**`apps/art/src/app/artists/(index)/page.tsx`**

- L26 · domain-name · `description: "Artists represented on lax.art.",`
- L74 · domain-name · `description="Artist profiles will appear here as works enter the lax.art catalogue."`

**`apps/art/src/app/for-artists/apply/images/route.ts`**

- L23 · domain-name · `return refuse(403, "This upload did not come from lax.art.");`

**`apps/art/src/app/for-artists/apply/page.tsx`**

- L129 · case · `description="Your LAX Account is disabled. Contact the gallery team and we will help."`

**`apps/art/src/app/preview/[token]/not-found.tsx`**

- L14 · related · `description="Preview links last 15 minutes. Ask for a new one from LAX Admin."`
- L15 · domain-name · `actions={<ArtStatusStateLink href="/">Go to lax.art</ArtStatusStateLink>}`

**`apps/art/src/app/session-expired/page.tsx`**

- L25 · domain-name · `description="Your lax.art session timed out for your security. Sign in again to pick up where you left off."`

**`apps/art/src/app/sign-in-error/page.tsx`**

- L19 · domain-name · `'lax.art sign-in problem (${reference})',`

**`apps/art/src/app/signed-out/page.tsx`**

- L29 · domain-name · `description="Your lax.art session has ended. You can keep browsing while signed out."`

**`apps/art/src/components/account/art-account-destination-list.tsx`**

- L26 · case · `{destination.external ? <span className="sr-only"> (LAX Account)</span> : null}`

**`apps/art/src/components/artist-application/application-status-views.tsx`**

- L137 · case · `<a href={accountHref}>Follow it in LAX Account</a>`
- L140 · domain-name · `<SecondaryLink href="/">Back to lax.art</SecondaryLink>`
- L166 · case · `<a href={accountHref}>Follow it in LAX Account</a>`
- L184 · case · `Your artist portal is open in your LAX Account. The gallery team will be in touch about`
- L185 · domain-name · `your profile on lax.art and the works to show first.`
- L246 · case · `description="You apply with your LAX Account, so your answers are saved and you can follow your application. Creating an account takes a minute."`

**`apps/art/src/components/artist/art-artist-sell-note.tsx`**

- L16 · case · `auction with LAX Bid; a specialist values it and guides you to the sale.`
- L23 · case · `<span className="sr-only"> on LAX Bid</span>`

**`apps/art/src/components/artwork/art-shop-editions.tsx`**

- L19 · case · `Editions available in LAX Shop`

**`apps/art/src/components/editorial/art-editorial-card.tsx`**

- L81 · domain-name · `label={card.kicker ?? "lax.art"}`

**`apps/art/src/components/favorites/art-artist-follow-control.client.tsx`**

- L111 · case · `Turn alerts back on in LAX Account`

**`apps/art/src/lib/account/account-nav.vm.ts`**

- L87 · case · `subtitle: "Sales and payouts, in LAX Account",`

**`apps/art/src/lib/account/account-profile.vm.ts`**

- L79 · case · `description: "Collectors sell through LAX Bid. Artists join through the artist portal.",`

**`apps/art/src/lib/artist-application/for-artists.content.ts`**

- L33 · domain-name · `body: "We show and place your original works at the gallery and on lax.art, with a specialist behind every conversation with a collector.",`
- L43 · case · `body: "Where it fits, selected works become limited editions in LAX Shop, made and released with you.",`
- L48 · case · `body: "Your works, sales and payouts in one place, in the same LAX Account you apply with.",`
- L83 · case · `body: "You apply with your LAX Account, so you can save your answers and come back to them.",`

**`apps/art/src/lib/artist/artist-page.composer.ts`**

- L107 · case · `label: 'Editions by ${artist.name} in LAX Shop',`
- L271 · domain-name · `'Discover works by ${artist.name} at lax.art.';`

**`apps/art/src/lib/artwork/artwork-detail-page.composer.ts`**

- L370 · domain-name · `'${artwork.title} by ${artwork.artistName} at lax.art.',`

**`apps/art/src/lib/artwork/artwork-detail.vm.ts`**

- L156 · domain-name · `"Every original at lax.art is sold directly by the gallery, by conversation rather than at a checkout. You ask about the work, we answer and, if you decide to b`
- L183 · case · `"The gallery does not take works on consignment. Collectors sell at auction with LAX Bid; artists can apply to be represented.",`

**`apps/art/src/lib/catalogue/artwork-catalogue-params.ts`**

- L68 · domain-name · `metaTitle: "Paintings for Sale | lax.art",`
- L70 · domain-name · `"Original paintings for sale from emerging and established artists, available to view at lax.art in London.",`
- L76 · domain-name · `metaTitle: "Sculptures for Sale | lax.art",`
- L77 · domain-name · `metaDescription: "Contemporary sculpture for sale from artists represented by lax.art, London.",`

**`apps/art/src/lib/editorial/how-to-sell.vm.ts`**

- L49 · case · `"Sell it at auction with LAX Bid. A specialist values the work and guides you from estimate to sale.",`
- L53 · case · `productName: "LAX Bid",`
- L62 · domain-name · `action: { label: "Apply to join", href: FOR_ARTISTS_PATH, productName: "lax.art" },`

**`apps/art/src/lib/enquiry/enquiry-confirmation.vm.ts`**

- L52 · case · `body: "Collectors sell through LAX Bid's Sell with LAX; artists apply to be represented.",`
- L94 · case · `note: "With a LAX Account you can save works, follow artists and keep your enquiries in one place.",`

**`apps/art/src/lib/favorites/follow-emails.ts`**

- L42 · case · `unverified: "Verify your email address in LAX Account to get these emails.",`

**`apps/shop/src/app/artists/(index)/page.tsx`**

- L21 · case · `const DESCRIPTION = "Artists with limited editions and prints in LAX Shop.";`
- L28 · case · `? 'Artists: ${query.letter.toUpperCase()} | LAX Shop'`
- L29 · case · `: "Artists | LAX Shop",`

**`apps/shop/src/app/artists/[slug]/page.tsx`**

- L42 · case · `artist.bio ?? 'Discover artworks by ${artist.name} in the LAX Shop catalogue.';`
- L89 · domain-name · `label: "About the artist on lax.art",`

**`apps/shop/src/app/artworks/(hub)/page.tsx`**

- L37 · case · `? 'Search results for “${state.q}” in the LAX Shop catalogue.'`

**`apps/shop/src/app/artworks/[slug]/page.tsx`**

- L78 · case · `artwork.description ?? '${artwork.title} by ${artwork.artistName} at LAX Shop.';`

**`apps/shop/src/app/basket/page.tsx`**

- L137 · case · `Sign in or create a LAX Account to pay. Your basket is kept and you come back to checkout.`

**`apps/shop/src/app/categories/(index)/page.tsx`**

- L11 · case · `description: "Explore the LAX Shop catalogue by category.",`

**`apps/shop/src/app/categories/[slug]/page.tsx`**

- L29 · case · `description: 'Explore ${category.label} artworks in the LAX Shop catalogue.',`

**`apps/shop/src/app/release-alerts/confirm/page.tsx`**

- L79 · case · `We will email you when LAX Shop releases a new edition. Every email has a link to stop`
- L98 · case · `Confirm and we will email you when LAX Shop releases a new edition. Until you do, we`

**`apps/shop/src/components/account/shop-account-shell.tsx`**

- L56 · case · `LAX Account settings`

**`apps/shop/src/components/catalogue/catalogue-states.tsx`**

- L87 · domain-name · `description="The gallery’s artists are preparing the next releases. Get one email when the next edition is published. Original works are on lax.art in the meant`
- L92 · domain-name · `See original works on lax.art`

**`apps/shop/src/components/checkout/checkout-form.tsx`**

- L399 · case · `<span className="sr-only"> in LAX Account (opens in a new tab)</span>`
- L419 · case · `legend="Saved addresses from your LAX Account"`
- L492 · case · `Save this address to your LAX Account`

**`apps/shop/src/components/checkout/guest-checkout.client.tsx`**

- L278 · case · `We use your email for this order and, if you ask, for news from LAX Shop. Read our{" "}`

**`apps/shop/src/components/home/sections/home-trust-strip.tsx`**

- L10 · case · `<section className="shop-home-trust" aria-label="Buying from LAX Shop">`

**`apps/shop/src/content/artwork-edition-copy.ts`**

- L26 · domain-name · `originalLink: "See the original at lax.art",`
- L31 · domain-name · `profileOnLaxArt: "Profile on lax.art",`

**`apps/shop/src/content/home/shop-home-content.ts`**

- L24 · domain-name · `emptyArtLabel: "See original works on lax.art",`
- L34 · domain-name · `laxArtLabel: "Read their full stories on lax.art",`
- L36 · domain-name · `profileLabel: "Read the profile on lax.art",`
- L48 · domain-name · `actionLabel: "Visit lax.art",`
- L55 · case · `actionLabel: "Visit LAX Bid",`

**`apps/shop/src/content/policies/help.ts`**

- L44 · case · `summary: "How to contact LAX Shop, with links to your orders and our policies.",`
- L62 · case · `items: ['[Your orders](${input.ordersHref})', '[LAX Account](${input.accountHref})'],`

**`apps/shop/src/lib/delivery/delivery-glance.ts`**

- L14 · related · `*    delivery-regions API's (the data LAX Admin edits);`

**`apps/shop/src/lib/home/home-page.composer.ts`**

- L23 · related · `/** The placed prints the release is chosen from; LAX Admin reads the same limit. */`

**`apps/shop/src/lib/home/home-release.ts`**

- L45 · related · `* The release in the first screen, by the shop-domain rule LAX Admin's Featured on home also`

**`apps/shop/src/lib/release-alerts/stop-copy.ts`**

- L29 · case · `confirmBody: "You will no longer get an email when LAX Shop releases a new edition.",`

**`apps/shop/src/lib/shop-api.server.ts`**

- L241 · related · `* never caches it, so a change in LAX Admin shows at once.`

**`apps/web/next.config.ts`**

- L104 · address · `hostname: "media.lax.bid",`
- L120 · address · `hostname: "test.lax.bid",`
- L125 · address · `hostname: "test-media.lax.bid",`

**`apps/web/src/app/(client)/collection/page.tsx`**

- L57 · case · `description={'Works ${organisation} owns through LAX Bid, and where each one is.'}`
- L74 · case · `LAX Account`

**`apps/web/src/app/(client)/settings/page.tsx`**

- L56 · case · `description={'How bidding and alerts work for ${organisation ?? "you"}. Your name, email and sign-in are in LAX Account.'}`

**`apps/web/src/app/(marketing)/about/page.tsx`**

- L34 · case · `pageName: "About LAX Bid",`
- L89 · case · `<LegalH2>Development of LAX Bid</LegalH2>`
- L99 · domain-name · `the LAX client platform, lax.art, which required over two years of design and`

**`apps/web/src/app/(marketing)/alerts/confirm/page.tsx`**

- L10 · case · `"Confirm your LAX Bid sale alerts.",`

**`apps/web/src/app/(marketing)/alerts/stop/page.tsx`**

- L11 · case · `"Stop LAX Bid alert emails.",`

**`apps/web/src/app/(marketing)/buy/page.tsx`**

- L29 · case · `{ name: "Buying at LAX Bid", path: "/buy" },`
- L53 · case · `Before you bid, create a LAX Bid account, set up your buyer profile, and accept our{" "}`

**`apps/web/src/app/(marketing)/cookies/page.tsx`**

- L180 · address · `tagging server at <code>https://gtm.lax.bid</code>, subject to Google&apos;s terms and`

**`apps/web/src/app/(marketing)/sell/private-sales/page.tsx`**

- L25 · case · `{ name: "Selling with LAX Bid", path: "/sell" },`

**`apps/web/src/app/(marketing)/shipping/page.tsx`**

- L59 · case · `LAX Bid coordinates domestic and international shipping for purchased lots through`
- L83 · case · `LAX Bid team. Final quotes may include packing, handling, insurance, carrier charges,`
- L143 · case · `Where required, LAX Bid may coordinate specialist packing, soft wrapping, framed-work`
- L174 · case · `LAX Bid may assist by providing relevant commercial invoices and available supporting`
- L178 · case · `<p>Customs delays are outside the control of LAX Bid and may affect delivery timelines.</p>`
- L207 · case · `LAX Bid reserves the right to withhold release where payment, identity, ownership,`
- L225 · case · `Purchased lots should be collected or shipped within the timeframe stated by LAX Bid`

**`apps/web/src/app/(marketing)/unsubscribe/page.tsx`**

- L14 · case · `"Update your LAX Bid email preferences.",`

**`apps/web/src/app/(task)/auctions-sign-in/page.tsx`**

- L24 · related · `"Sign in to LAX Auctions",`
- L25 · related · `"Use your LAX account to bid on LAX Auctions.",`
- L29 · related · `* Where the issuer sends LAX Auctions sign-in on lax.bid. It signs the person in to Bid, asks for`
- L93 · related · `description="Add your name and mobile number to bid on LAX Auctions. We'll save them to your LAX account."`

**`apps/web/src/app/(task)/auctions-sign-in/sign-out-failed/page.tsx`**

- L12 · related · `"Signing out of LAX Auctions didn't finish.",`
- L16 · related · `* Where the issuer sends a LAX Auctions sign-out that failed. "Try again" repeats the same`

**`apps/web/src/app/(task)/auth/activate/expired/page.tsx`**

- L6 · case · `const description = "Request a fresh activation link for your LAX Account.";`

**`apps/web/src/app/(task)/auth/activate/page.tsx`**

- L8 · case · `const description = "Activate your LAX Account with a secure sign-in link.";`

**`apps/web/src/app/(task)/auth/activate/set-password/page.tsx`**

- L15 · case · `"Choose a password for faster sign-in on LAX Bid.",`

**`apps/web/src/app/(task)/invitations/accept/[token]/page.tsx`**

- L14 · case · `"Accept access to LAX products with your LAX Account.",`

**`apps/web/src/app/(task)/onboarding/account/page.tsx`**

- L15 · case · `"Tell us how you plan to use LAX Bid and accept our Conditions of Business.",`

**`apps/web/src/app/(task)/register/page.tsx`**

- L7 · case · `"Register for a LAX Account to bid, sell, and manage your collection.",`

**`apps/web/src/app/(task)/register/verify-pending/page.tsx`**

- L9 · case · `"Check your inbox to finish setting up your LAX Account.",`

**`apps/web/src/app/(task)/reset-password/page.tsx`**

- L7 · case · `"Choose a new password for your LAX Account.",`

**`apps/web/src/app/(task)/verify-email/page.tsx`**

- L29 · case · `"Confirm your LAX Account email address.",`

**`apps/web/src/app/account-suspended/page.tsx`**

- L12 · case · `"Your LAX Account is suspended.",`

**`apps/web/src/components/analytics/analytics-debug-panel.tsx`**

- L117 · address · `"Pushed page_view — check Network for gtm.lax.bid or google-analytics.com",`
- L131 · address · `Ping gtm.lax.bid`
- L136 · address · `Network: filter <code>gtm.lax.bid</code> OR <code>google-analytics</code>. No hits anywhere`

**`apps/web/src/components/auth/auctions-sign-in-details-form.tsx`**

- L55 · related · `/** Name and mobile LAX Auctions needs, saved to the Bid profile, then on to LAX Auctions. */`
- L139 · related · `description="LAX Auctions uses it to reach you about your bids."`

**`apps/web/src/components/auth/auctions-sign-in-notice.tsx`**

- L15 · related · `/** Where LAX Auctions lives; every refusal offers a way back to it. */`
- L17 · related · `/** What the person can do here instead. Without one, going back to LAX Auctions is the action. */`
- L22 · related · `* A page that explains why LAX Auctions sign-in can't continue, with the problem as the heading.`
- L23 · related · `* The primary button is the one thing to do next; going back to LAX Auctions is always on the`

**`apps/web/src/components/connect/connect-error-boundary.tsx`**

- L41 · address · `contact support@lax.bid.`

**`apps/web/src/components/dashboard/bids/offers/reoffer-offer-answer.tsx`**

- L122 · case · `LAX Bid terms of sale`

**`apps/web/src/components/dashboard/purchases/delivery-address-picker.tsx`**

- L63 · case · `: "It is saved to your LAX Account address book, so you can pick it again next time."`

**`apps/web/src/components/dashboard/seller/collection-view.tsx`**

- L155 · case · `description={'Works ${organisation} buys through LAX Bid appear here.'}`

**`apps/web/src/components/dashboard/settings-inset-nav.tsx`**

- L92 · case · `subtitle="Manage your LAX Account: profile, security, addresses"`

**`apps/web/src/components/dashboard/settings/alerts-settings.tsx`**

- L209 · domain-name · `. Alerts from LAX Shop and lax.art are in{" "}`
- L209 · case · `. Alerts from LAX Shop and lax.art are in{" "}`
- L211 · case · `LAX Account`

**`apps/web/src/components/dashboard/settings/bid-settings-sections.tsx`**

- L41 · case · `: "Where you stand to bid on LAX Bid."`

**`apps/web/src/components/layout/account-zone-preference.tsx`**

- L21 · case · `const SAVED_NOTE = "Saved to your LAX Account, so your emails use it too.";`

**`apps/web/src/components/lot-card/lot-card-line.tsx`**

- L68 · related · `// A lot run on LAX Auctions: the words are longer than a card is wide, so the label`

**`apps/web/src/components/lot-page/lot-secondary-actions.tsx`**

- L90 · related · `* A lot run on ATG is not watched here (its clock and bids are on LAX Auctions): Share alone.`

**`apps/web/src/components/marketing/atg-external-bidding.tsx`**

- L43 · related · `/** The main button's address: the sale's page on LAX Auctions, or its home when none is set. */`
- L78 · related · `* The panel's actions. Normally one button to LAX Auctions, then "Also on the-saleroom" when staff`
- L80 · related · `* result on LAX Auctions drops to a text link.`
- L214 · related · `/** Read-only lax.bid catalogue: bidding and registration happen on LAX Auctions. */`

**`apps/web/src/components/marketing/atg-panel-extras.tsx`**

- L35 · related · `/** A link to LAX Auctions that is not the panel's main action: text, in a new tab. */`

**`apps/web/src/components/marketing/consent/consent-bar.tsx`**

- L72 · case · `Essential cookies keep LAX Bid running; analytics cookies need your permission.{" "}`

**`apps/web/src/components/marketing/faq/faq-data.ts`**

- L45 · case · `body: "Create a LAX Bid account and complete your buyer profile. Buyer agents must register and be approved for each sale before placing bids on that sale. Iden`
- L75 · case · `body: "All bids submitted through LAX Bid are binding. By placing a bid, you are entering into a contractual obligation to complete the purchase if successful."`
- L80 · case · `body: "Bids cannot be withdrawn once placed, except at the discretion of LAX Bid.",`
- L91 · case · `body: 'Unless stated otherwise, LAX Bid’s buyer’s premium is ${SITE_BUYERS_PREMIUM_STANDARD} on the hammer price up to ${SITE_BUYERS_PREMIUM_THRESHOLD} and ${SI`
- L131 · case · `body: "In the event of technical disruption, LAX Bid reserves the right to take appropriate action, including pausing or restarting a sale where necessary.",`
- L136 · case · `body: "LAX Bid reserves the right to amend, postpone, or withdraw any lot or sale at its discretion.",`

**`apps/web/src/components/marketing/lot-quick-look/saleroom-lot-card-extras.tsx`**

- L15 · related · `// Watching a lot run on ATG does nothing here: its clock and bids are on LAX Auctions.`

**`apps/web/src/components/marketing/lot-quick-look/types.ts`**

- L63 · related · `/** A lot run on ATG: no Bid and no Watch here; those are on LAX Auctions. */`

**`apps/web/src/components/marketing/sale-mobile-summary-bar.tsx`**

- L81 · related · `/** A sale run on ATG: no LAX clock and no live count here; those are on LAX Auctions. */`

**`apps/web/src/components/marketing/search-fallback.tsx`**

- L122 · case · `note="Sold at LAX Bid. Prices include buyer’s premium."`

**`apps/web/src/components/not-found/not-found-copy.ts`**

- L83 · case · `{ href: "/", label: "Go to the LAX Bid home page" },`

**`apps/web/src/components/organisation-team/activity-view.tsx`**

- L226 · case · `Kept for 12 months. Each person&apos;s sign-ins and security are in their LAX Account.`

**`apps/web/src/components/organisation-team/two-step-policy-panel.tsx`**

- L172 · case · `: "Members will be able to turn two-step off in their own LAX Account."`

**`apps/web/src/components/private-sales/enquiring-as-card.tsx`**

- L49 · case · `{email} · from your LAX Account`

**`apps/web/src/components/sections/artists/artist-works-grid.tsx`**

- L61 · related · `// A lot run on ATG is watched on LAX Auctions, not here.`

**`apps/web/src/components/sections/artwork/redesign/lot-more-from-rail.tsx`**

- L146 · related · `// A lot run on ATG is watched on LAX Auctions, not here.`

**`apps/web/src/components/sections/home/build-home-composition.ts`**

- L94 · related · `// lead with it like any other sale (bidding itself stays on LAX Auctions).`

**`apps/web/src/components/sections/home/home-fetchers.ts`**

- L39 · related · `* its card shows the LAX Auctions line, never a LAX price, clock or watch.`

**`apps/web/src/components/sections/home/sections/home-artists.tsx`**

- L16 · case · `subtitle="With works on sale or recently sold at LAX Bid"`

**`apps/web/src/components/sections/home/sections/home-live-card-action.tsx`**

- L24 · related · `* status, a link to LAX Auctions, or nothing. The page is cached for everyone, so the signed-in`

**`apps/web/src/components/sections/home/sections/home-selling-band.tsx`**

- L17 · case · `sold: "Work sold at LAX Bid",`
- L18 · case · `comingUp: "Coming up at LAX Bid",`
- L19 · case · `staff: "Works at LAX Bid",`
- L20 · case · `placeholder: "Works at LAX Bid",`
- L30 · case · `label="Works at LAX Bid"`
- L78 · case · `eyebrow="Selling with LAX Bid"`

**`apps/web/src/components/sections/press/press-coverage-list.tsx`**

- L44 · case · `description="Articles about LAX Bid sales will appear here."`

**`apps/web/src/components/sections/saleroom/hero/saleroom-hero-copy.ts`**

- L37 · related · `// An ATG-run sale keeps its count of lots in every phase; the lots close on LAX Auctions.`

**`apps/web/src/components/sections/saleroom/hero/saleroom-hero-timing-block.tsx`**

- L33 · related · `// A sale run on ATG shows no LAX clock: when it opens and closes is on LAX Auctions.`

**`apps/web/src/components/sections/saleroom/sale-visit-actions.tsx`**

- L28 · address · `const uid = '${sale.id}@lax.bid';`
- L39 · case · `"PRODID:-//LAX Bid//Lot//EN",`

**`apps/web/src/components/sections/sales/sales-calendar-empty.tsx`**

- L61 · case · `The LAX Bid newsletter: new sales and results. Unsubscribe at any time.`

**`apps/web/src/components/shell/bid-staff-frame.tsx`**

- L185 · case · `LAX Account`

**`apps/web/src/components/shell/context-banner-slot.tsx`**

- L6 · related · `* down from where it sits in LAX Admin.`

**`apps/web/src/components/workspace/workspace-nav-list.tsx`**

- L64 · case · `<span className="sr-only"> (opens LAX Account)</span>`

**`apps/web/src/lib/actions/admin-atg.ts`**

- L110 · related · `/** Save, or clear with null, the sale's page on LAX Auctions. The API checks the host. */`
- L139 · related · `// The link's refusals (422 not a page on the site, 409 not a LAX Auctions sale) carry their`

**`apps/web/src/lib/actions/admin/admin-staff-roles.ts`**

- L77 · related · `/** Asks LAX Admin to give a person one more role, with an optional end date and a reason. */`
- L91 · related · `/** Asks LAX Admin to end one of a person's roles now, with a reason. */`

**`apps/web/src/lib/analytics/gtm-health.client.ts`**

- L4 · address · `const res = await fetch("https://gtm.lax.bid/healthy");`
- L5 · address · `return 'gtm.lax.bid/healthy → ${res.status}';`
- L7 · address · `return 'gtm.lax.bid fetch failed: ${String(e)}';`

**`apps/web/src/lib/artists/directory-presets.ts`**

- L57 · case · `"Explore the artists, makers, brands, marques, authors, mints, and producers behind LAX Bid auction lots.",`
- L66 · case · `"A curated spotlight on artists, makers, and brands the LAX Bid specialist team is following right now.",`
- L84 · case · `"Catalogue of historical and deceased artists with works appearing in LAX Bid auctions.",`
- L93 · case · `"Named human creators — painters, sculptors, photographers — with works in the LAX Bid catalogue.",`
- L102 · case · `"Craftspeople, ateliers, and studios — furniture, ceramics, watchmaking and more — in the LAX Bid catalogue.",`
- L111 · case · `"Commercial brands and houses (Hermès, Cartier, etc.) represented across LAX Bid auctions.",`
- L120 · case · `"Vehicle and luxury-goods marques — Ferrari, Patek Philippe, and others — represented in LAX Bid auctions.",`
- L182 · case · `} with works appearing in LAX Bid auctions.',`
- L220 · case · `heroDescription: 'Browse approved artists, makers, and brands whose name starts with ${display} on LAX Bid.',`
- L279 · case · `? "Browse historical artists, makers, and brands born before 1800 with works appearing in LAX Bid auctions."`
- L280 · case · `: 'Browse artists, makers, and brands born in the ${decade} with works in the LAX Bid catalogue.',`
- L350 · case · `heroDescription: 'Browse ${label} artists, makers, and brands with works appearing in LAX Bid auctions.',`

**`apps/web/src/lib/auth/auctions-return-target.ts`**

- L11 · related · `* Where "Back to LAX Auctions" goes: the exact page the person came from when the link carried`
- L12 · related · `* one on LAX Auctions' own site (as a full address or a same-site path), otherwise the site's`

**`apps/web/src/lib/auth/auctions-sign-in-notices.ts`**

- L3 · related · `/** The label of every way back to LAX Auctions: the notice pages and the task header use this one. */`
- L4 · related · `export const BACK_TO_AUCTIONS_LABEL = "Back to LAX Auctions";`
- L6 · related · `/** What the person can do on the page besides going back to LAX Auctions. */`
- L22 · related · `/** Absent when going back to LAX Auctions is the only thing to do. */`
- L42 · related · `"It can't be used on LAX Auctions while it's being deleted. If you didn't ask for this, contact us.",`
- L52 · related · `description: 'LAX Auctions accepts email addresses of up to ${AUCTIONS_PLATFORM_TEXT_MAX} characters. Contact us and we'll help you bid.',`
- L57 · related · `description: "Go back to LAX Auctions and choose Sign in again.",`

**`apps/web/src/lib/auth/auctions-sign-in.ts`**

- L15 · related · `/** Values LAX Auctions sent with its sign-in request, passed back unchanged. */`

**`apps/web/src/lib/auth/services/auctions-sign-in.client.ts`**

- L10 · related · `/** Saves the name and mobile LAX Auctions needs to the Bid profile. */`

**`apps/web/src/lib/auth/verify-email-callback-url.ts`**

- L5 · address · `* test-auth.lax.bid), which has no Next.js '/verify-email' page — always use`

**`apps/web/src/lib/bff/auth-entry-intent.server.ts`**

- L48 · related · `* Someone sent here by LAX Auctions comes back to its sign-in page after signing in, so the`

**`apps/web/src/lib/bff/config.server.ts`**

- L23 · address · `(process.env.NODE_ENV === "production" ? "https://lax.bid" : "http://localhost:3000")`

**`apps/web/src/lib/catalog/atg-bid-link.ts`**

- L9 · related · `/** What the link reads from a sale: the page staff entered for it on LAX Auctions, if any. */`
- L14 · related · `* until LAX Auctions accepts the sign-in tokens.`
- L20 · related · `/** The sale's own page on LAX Auctions, or null when none is set or it is not on the site's host. */`
- L27 · related · `* LAX Auctions home when none is known. With sign-in first on, the same page, reached through`

**`apps/web/src/lib/catalog/atg-lot-page.ts`**

- L35 · related · `const NEUTRAL_BADGE: LotBadgeCopy = { label: "On LAX Auctions", tone: "neutral", dot: false };`

**`apps/web/src/lib/catalog/atg-public-copy.ts`**

- L15 · related · `export const LAX_AUCTIONS = "LAX Auctions";`
- L17 · related · `/** The main button of a live sale or lot run on LAX Auctions. */`
- L73 · related · `/** The link's words; null when there is nothing more to do on LAX Auctions. */`

**`apps/web/src/lib/data/http/admin-users.types.ts`**

- L16 · related · `/** Holds a LAX Admin role now, which makes the account staff even when 'role' is client. */`

**`apps/web/src/lib/data/http/alerts.client.ts`**

- L73 · case · `return { ok: false, error: "We couldn't reach LAX Bid. Check your connection and try again." };`

**`apps/web/src/lib/data/http/staff-roles.server.ts`**

- L20 · related · `/** A change asked for that LAX Admin has not applied yet. */`
- L50 · related · `/** One LAX Admin role a person holds, will hold, or is waiting for. */`
- L72 · related · `/** A person's LAX Admin roles, or null when they could not be read. */`

**`apps/web/src/lib/home-sections/also-live.ts`**

- L50 · related · `/** Where a live sale takes its bids: LAX Auctions, the room alone, or the sale page's registration. */`

**`apps/web/src/lib/home-sections/build-home-sections.ts`**

- L91 · case · `? "The last twelve months at LAX Bid"`

**`apps/web/src/lib/home-sections/live-card-action.ts`**

- L6 · related · `/** Run on ATG: bidding and registration happen on LAX Auctions. */`
- L27 · related · `* get no bidding actions; a sale run on ATG sends everyone else to LAX Auctions; an in-room sale`

**`apps/web/src/lib/home-sections/lot-card.ts`**

- L38 · related · `// A lot run on ATG has no LAX watch: its bids, clock and alerts are on LAX Auctions.`

**`apps/web/src/lib/home-sections/notable-results.ts`**

- L27 · case · `subtitle: "The highest prices at LAX Bid in the last 12 months",`

**`apps/web/src/lib/home-sections/results-band.ts`**

- L18 · related · `export const ATG_SOLD_NOTE = "Sold at LAX Auctions";`
- L43 · related · `const sale = atg ? "sold at LAX Auctions" : price ? 'sold for ${price}' : "sold";`

**`apps/web/src/lib/home-sections/selling.ts`**

- L9 · case · `comingUp: "Coming up at LAX Bid",`

**`apps/web/src/lib/hotkeys/client-hotkey-help-dialog.tsx`**

- L6 · related · `"The same keys as LAX Admin and Bid admin. Shortcuts are optional; every action also has a button.";`

**`apps/web/src/lib/hotkeys/client-hotkeys.ts`**

- L2 · related · `* The client workspace's key set: the same keys as LAX Admin and Bid admin where the job is the`

**`apps/web/src/lib/invitations/staff-access-launch.server.ts`**

- L50 · case · `cta: admin ? "Open Shop Admin" : "Open LAX Shop",`

**`apps/web/src/lib/lax-account-url.ts`**

- L13 · address · `* - in a production build they go to the live portal, 'https://account.lax.bid', the same`
- L22 · address · `export const DEFAULT_LAX_ACCOUNT_ORIGIN = "https://account.lax.bid";`

**`apps/web/src/lib/lot-page/lot-template-props.ts`**

- L67 · related · `* them with ATG's own surcharge, so they never disagree with what LAX Auctions charges.`

**`apps/web/src/lib/marketing-cover/bid-cover.adapter.ts`**

- L66 · related · `* Run on ATG: bidding and registration happen on LAX Auctions, so the cover offers no "Register`

**`apps/web/src/lib/marketing/artwork/view-models/rail.ts`**

- L20 · related · `* of any price, and has no Bid, Watch or closing clock: those are on LAX Auctions.`

**`apps/web/src/lib/marketing/results-page.vm.ts`**

- L56 · related · `/** One note under the strip for a sale run on ATG ("Sold at LAX Auctions"); null otherwise. */`

**`apps/web/src/lib/marketing/saleroom-page.vm.ts`**

- L237 · related · `// Lots of an ATG sale close one by one on LAX Auctions, so once they have started closing the`

**`apps/web/src/lib/marketing/saleroom/mappers.ts`**

- L233 · related · `// An ATG-run lot has no LAX clock: its real closing time is on LAX Auctions.`

**`apps/web/src/lib/marketing/saleroom/overview-content.ts`**

- L5 · related · `* starting, ending and premium facts are LAX's own and would disagree with LAX Auctions, so such`

**`apps/web/src/lib/marketing/saleroom/view-models.ts`**

- L28 · related · `* A sale run on ATG: bids, clocks and live counts are on LAX Auctions, so the hero shows no`

**`apps/web/src/lib/marketing/sell-flow-copy.ts`**

- L28 · case · `"A verified email on your LAX Account (required to send)",`
- L34 · case · `"LAX Bid works with consignors to place fine art, watches, motor cars, design, and exceptional objects into carefully edited online timed sales and in-person sa`

**`apps/web/src/lib/marketing/sell-landing.ts`**

- L13 · case · `export const SELL_HERO_TITLE = "Sell with LAX Bid";`
- L77 · case · `return 'LAX Bid is run by ${entity.name}, ${street}. We check the identity of every buyer.';`

**`apps/web/src/lib/notifications/alert-matrix-copy.ts`**

- L29 · case · `"new-sales": { label: "New sales", description: "When LAX Bid announces a sale" },`

**`apps/web/src/lib/organisation-home/load-organisation-home.server.ts`**

- L93 · case · `return welcomeCard ? steps : 'Welcome to LAX Bid. ${steps}';`

**`apps/web/src/lib/push/device-push.vm.ts`**

- L23 · case · `detail: "This browser can't show app alerts. They still arrive in LAX Bid and by email.",`
- L37 · case · `detail: "The App alerts above also reach this device when LAX Bid is closed.",`
- L44 · case · `? "Add LAX Bid to your home screen first, then turn this on (needed on iPhone)."`
- L47 · case · `: "Turn on to get the App alerts above on this device when LAX Bid is closed.",`

**`apps/web/src/lib/services/client/notifications-inbox.client.ts`**

- L30 · case · `error: "We couldn't reach LAX Bid. Check your connection and try again.",`
- L49 · case · `return { ok: false, error: "We couldn't reach LAX Bid. Check your connection and try again." };`
- L68 · case · `error: "We couldn't reach LAX Bid. Check your connection and try again.",`
- L84 · case · `return { ok: false, error: "We couldn't reach LAX Bid. Check your connection and try again." };`
- L101 · case · `return { ok: false, error: "We couldn't reach LAX Bid. Check your connection and try again." };`
- L148 · case · `return { ok: false, error: "We couldn't reach LAX Bid. Check your connection and try again." };`

**`apps/web/src/lib/services/impl/admin-staff-role.service.ts`**

- L8 · related · `* path ('roles' for Bid admin, 'lax-admin-roles' for LAX Admin).`

**`apps/web/src/lib/services/interfaces/admin-staff-role-service.ts`**

- L18 · related · `/** The same for LAX Admin roles, which Bid admin manages too. */`

**`apps/web/src/lib/workspace/recent-searches.ts`**

- L12 · identifier · `const keyFor = (accountId: string) => 'lax.bid.workspace.recent-search.${accountId}';`

**`packages/accounting-domain/README.md`**

- L35 · domain-name · `'BID', 'SHOP', 'ART'). It is injective over '(product, kind, sourceId)', so Shop order 123 and lax.art`
- L187 · case · `| 'shop_original_sale_paid' | contact, invoice, payment | Flow 22: an original sold directly in LAX Shop. Books issues its invoice (F17) in London Art Exchange `

**`packages/accounting-zoho-books/README.md`**

- L106 · domain-name · `- **What VAT should Shop / lax.art documents carry?** London Art Exchange Ltd is not VAT registered in Books, but`

**`packages/alerts/src/domain/topic-catalogue.ts`**

- L39 · case · `subjectForMany: (count) => '${count} new sales on LAX Bid',`
- L41 · case · `"We'll email you when LAX Bid announces a new sale. At most one email a day. You can stop at any time.",`
- L78 · case · `subjectForMany: (count) => '${count} new editions in LAX Shop',`
- L80 · case · `"We'll email you when LAX Shop releases new editions. At most one email a day. You can stop at any time.",`
- L93 · case · `stopLabel: "Stop LAX Shop alerts to this address",`
- L105 · domain-name · `"You follow an artist on lax.art. We'll email you when new works arrive. At most one email a day.",`

**`packages/auth/src/auth-hooks/account-hooks.ts`**

- L38 · case · `"There is already a LAX Account for this email. Sign in the way you usually do.";`
- L40 · case · `const LINK_NOT_FROM_ACCOUNT_MESSAGE = "Add Google or Apple from LAX Account, under Security.";`

**`packages/auth/src/auth-hooks/sign-up-via.ts`**

- L4 · related · `* The field the hosted pages add to the request when the person reached them from LAX Auctions:`
- L23 · related · `* True when the request that is creating an account came from the LAX Auctions pages. It is a hint`

**`packages/auth/src/passkey-plugin.ts`**

- L9 · address · `* issuer's host ('auth.lax.bid', 'test-auth.lax.bid' on test, so a test passkey never appears on`
- L17 · address · `/** The issuer's origin, 'https://auth.lax.bid': the only origin a ceremony may come from. */`

**`packages/auth/src/plugins/jwt-oidc.ts`**

- L71 · address · `const webBase = (webOrigin ?? "https://lax.bid").replace(/\/$/, "");`

**`packages/auth/src/server.ts`**

- L20 · address · `* **'__Host-' prefix:** Not used — incompatible with 'Domain' for '*.lax.bid'.`
- L56 · address · `/** Stable external OIDC issuer, e.g. https://auth.lax.bid */`
- L221 · address · `'${(env.webOrigin ?? "https://lax.bid").replace(/\/$/, "")}/dashboard/settings/sessions';`

**`packages/auth/src/social-sign-in-policy.ts`**

- L31 · related · `/** Holds a staff access marker in LAX Bid or LAX Admin. */`

**`packages/auth/src/two-factor-enforcement.ts`**

- L177 · address · `const authOrigin = options.authOrigin ?? "https://auth.lax.bid";`

**`packages/branding/src/lax-social-links.ts`**

- L25 · identifier · `instagram: "https://www.instagram.com/lax.bid",`

**`packages/branding/src/lockup/lockup.ts`**

- L85 · case · `bid: "LAX Bid",`
- L86 · case · `"bid-compact": "LAX Bid",`
- L88 · case · `shop: "LAX Shop",`
- L89 · case · `"shop-exchange": "LAX Shop",`
- L90 · domain-name · `art: "lax.art",`
- L91 · case · `account: "LAX Account",`
- L92 · case · `"account-compact": "LAX Account",`

**`packages/branding/src/site.ts`**

- L5 · case · `export const SITE_NAME = "LAX Bid";`
- L6 · case · `export const SITE_SHORT_NAME = "LAX Bid";`
- L18 · address · `export const SITE_CONTACT_EMAIL = "info@lax.bid";`
- L19 · address · `export const SITE_SUPPORT_EMAIL = "support@lax.bid";`
- L20 · address · `export const SITE_PRESS_EMAIL = "pr@lax.bid";`
- L21 · address · `export const SITE_CONSIGNMENT_EMAIL = "consignment@lax.bid";`
- L22 · address · `export const SITE_COMPLAINTS_EMAIL = "complaints@lax.bid";`

**`packages/domain/src/collection-ics.ts`**

- L90 · identifier · `const UID_DOMAIN = "lax.bid";`

**`packages/domain/src/lax-auctions-use.ts`**

- L2 · related · `* What Bid keeps about a person's use of LAX Auctions: when their account was created during a`
- L3 · related · `* LAX Auctions sign-in, and the first and latest time LAX Account signed them in there. The rules`
- L7 · related · `/** Set once, when the account was created during a LAX Auctions sign-in. Never moves. */`
- L48 · related · `/** Records that the account was created during a LAX Auctions sign-in. The first time stays. */`

**`packages/domain/src/lot-page/bid-entry.ts`**

- L66 · case · `"New to LAX Bid? Create a LAX Account, then register for this sale. It takes about two minutes.";`

**`packages/domain/src/member-leave-policy.ts`**

- L9 · case · `personal_account: "This is your own account. You can close it from LAX Account instead.",`

**`packages/domain/src/sale-results-summary.ts`**

- L97 · related · `/** The sale was sold on ATG ("Sold at LAX Auctions"): its lots show no LAX price. */`

**`packages/exports/src/documents/bid-invoice.pdf.ts`**

- L168 · case · `doc.font("Body-Bold").fontSize(18).text("LAX Bid");`

**`packages/exports/src/documents/consignment-agreement.pdf.ts`**

- L85 · case · `doc.font("Helvetica-Bold").fontSize(18).text("LAX Bid");`
- L110 · case · `: "Not accepted yet. Accept it in your LAX Bid account to confirm the consignment.",`

**`packages/identity-contracts/src/account-device-products.ts`**

- L9 · case · `{ name: "LAX Account", clientId: "lax-account-web" },`
- L10 · case · `{ name: "LAX Bid", clientId: "lax-bid-web" },`
- L11 · case · `{ name: "LAX Shop", clientId: "lax-shop-web" },`
- L12 · domain-name · `{ name: "lax.art", clientId: "lax-art-web" },`

**`packages/identity-contracts/src/auctions-bidder-profile.ts`**

- L5 · related · `* LAX Auctions (the auction platform's white-label site) signs people in with their LAX`

**`packages/identity-contracts/src/clients.ts`**

- L55 · case · `displayName: "LAX Bid Web",`
- L58 · address · `"https://lax.bid/api/auth/callback/lax-bid-web",`
- L59 · address · `"https://test.lax.bid/api/auth/callback/lax-bid-web",`
- L63 · address · `"https://lax.bid/",`
- L64 · address · `"https://test.lax.bid/",`
- L70 · address · `backchannelLogoutUri: "https://lax.bid/api/auth/backchannel-logout",`
- L71 · address · `testBackchannelLogoutUri: "https://test.lax.bid/api/auth/backchannel-logout",`
- L77 · related · `displayName: "LAX Shop Admin",`
- L80 · address · `"https://test-shop-admin.lax.bid/api/auth/callback",`
- L81 · address · `"https://admin.shop.lax.art/api/auth/callback",`
- L85 · address · `"https://test-shop-admin.lax.bid/",`
- L86 · address · `"https://admin.shop.lax.art/",`
- L99 · address · `backchannelLogoutUri: "https://admin.shop.lax.art/api/auth/backchannel-logout",`
- L100 · address · `testBackchannelLogoutUri: "https://test-shop-admin.lax.bid/api/auth/backchannel-logout",`
- L106 · domain-name · `displayName: "lax.art Web",`
- L110 · address · `"https://test-art.lax.bid/auth/callback",`
- L117 · address · `"https://test-art.lax.bid/",`
- L118 · address · `"https://test-art.lax.bid/signed-out",`
- L133 · address · `testBackchannelLogoutUri: "https://test-art.lax.bid/api/auth/backchannel-logout",`
- L139 · case · `displayName: "LAX Shop Web",`
- L142 · address · `"https://shop.lax.art/auth/callback",`
- L143 · address · `"https://test-shop.lax.bid/auth/callback",`
- L149 · address · `"https://shop.lax.art/",`
- L150 · address · `"https://shop.lax.art/signed-out",`
- L151 · address · `"https://test-shop.lax.bid/",`
- L152 · address · `"https://test-shop.lax.bid/signed-out",`
- L166 · address · `backchannelLogoutUri: "https://shop.lax.art/api/auth/backchannel-logout",`
- L167 · address · `testBackchannelLogoutUri: "https://test-shop.lax.bid/api/auth/backchannel-logout",`
- L173 · case · `displayName: "LAX Account",`
- L176 · address · `"https://test-account.lax.bid/api/auth/callback",`
- L177 · address · `"https://account.lax.bid/api/auth/callback",`
- L181 · address · `"https://test-account.lax.bid/",`
- L182 · address · `"https://account.lax.bid/",`
- L202 · address · `backchannelLogoutUri: "https://account.lax.bid/api/auth/backchannel-logout",`
- L203 · address · `testBackchannelLogoutUri: "https://test-account.lax.bid/api/auth/backchannel-logout",`
- L210 · address · `redirectUris: ["com.lax.bid:/oauth/callback"],`

**`packages/identity-contracts/src/events.ts`**

- L31 · related · `/** A new account was created during a LAX Auctions sign-in. Ids and a time only. */`

**`packages/identity-contracts/src/hosted-context.ts`**

- L7 · related · `* - 'auctions': a person on their way to bid on LAX Auctions, the white-label auction site.`

**`packages/identity-contracts/src/lax-auctions-sign-in.ts`**

- L6 · related · `* Identity tells Bid that it issued a LAX Auctions sign-in token for a person. Bid stamps the time`

**`packages/identity-contracts/src/resources.ts`**

- L12 · related · `* 'lax.staff.tools.read' is the read-only scope LAX Admin exchanges for to ask Bid which staff`
- L47 · address · `uri: "https://api.lax.bid",`
- L59 · address · `uri: "https://ws.lax.bid",`
- L64 · address · `uri: "https://shop.lax.art/api",`

**`packages/identity-contracts/src/ssf.ts`**

- L20 · address · `LAX_IDENTITY_MERGED: "https://schemas.lax.bid/secevent/identity/event-type/account-merged",`
- L34 · address · `endpoint: "https://api.lax.bid/ssf/events",`
- L35 · address · `testEndpoints: ["https://test-api.lax.bid/ssf/events"],`
- L41 · address · `endpoint: "https://shop.lax.art/api/ssf/events",`
- L42 · address · `testEndpoints: ["https://test-shop.lax.bid/api/ssf/events"],`

**`packages/identity-rp/src/sign-in-callback-error.ts`**

- L15 · case · `server_error: "LAX Account isn’t responding right now. Try again in a moment.",`
- L16 · case · `temporarily_unavailable: "LAX Account isn’t responding right now. Try again in a moment.",`

**`packages/lax-ecosystem/README.md`**

- L3 · case · `Cross-product contracts and pure view models shared by Bid, Shop, Art and LAX Account.`
- L25 · case · `- 'business' is the legal entity that owns the record ('lax_bid' or 'lax_art'; LAX Shop`
- L26 · case · `belongs to LAX Art). House stock is never part of a client contract.`

**`packages/lax-ecosystem/src/lax-account-origin.ts`**

- L11 · address · `export const DEFAULT_LAX_ACCOUNT_ORIGIN = "https://account.lax.bid";`

**`packages/marketing-ui/src/alerts/alert-link-copy.ts`**

- L49 · case · `brandName: "LAX Bid",`
- L53 · case · `'We'll email ${address} when LAX Bid announces a new sale. At most one email a day.',`
- L69 · case · `readyTitle: "Stop LAX Bid alert emails?",`
- L71 · case · `allButton: "Stop all LAX Bid alerts",`
- L89 · case · `home: { label: "Back to LAX Bid", href: "/" },`

**`packages/marketing-ui/src/cover/cover-fixtures.ts`**

- L388 · domain-name · `note: "The full profile lives on lax.art, so the link says so.",`
- L396 · domain-name · `link: { label: "Full profile on lax.art", href: "#profile" },`
- L427 · case · `time: "LAX Shop",`

**`packages/shop-contracts/src/admin-auction-offer.ts`**

- L7 · related · `* LAX Admin's "Offer at auction": staff move an original from lax.art to a LAX Bid sale. The`

**`packages/shop-contracts/src/admin-code-registry.ts`**

- L4 · related · `* LAX's code registries in LAX Admin (design zoho-catalogue-master 10.2): the artist codes, each`

**`packages/shop-contracts/src/admin-consignor-agreement.ts`**

- L4 · related · `* Consignor agreements in LAX Admin (register item ZI-5, docs/design/decision-pack-2026-11-17.md`

**`packages/shop-contracts/src/admin-gallery-sales.ts`**

- L4 · related · `* LAX Admin › Record a sale made outside the shop › Sold by LAX in the gallery (design:`

**`packages/shop-contracts/src/admin-move-agreement.ts`**

- L5 · related · `* What a move dialog in LAX Admin ("Offer at auction", "Offer on lax.art") reads about the work's`

**`packages/shop-contracts/src/admin-offer-on-lax-art.ts`**

- L6 · related · `* LAX Admin's "Offer on lax.art": staff turn an original from the From Zoho register into a`

**`packages/shop-contracts/src/admin-people-lists.ts`**

- L8 · related · `* The people lists in LAX Admin: clients, staff and the audit log. Each takes a search, its own`
- L44 · related · `/** Active staff can sign in to LAX Admin; access removed keeps the record for the audit log. */`

**`packages/shop-contracts/src/admin-release-alerts.ts`**

- L3 · related · `/** Who is on the release alert list, for LAX Admin. */`

**`packages/shop-contracts/src/admin-saved-views.ts`**

- L3 · related · `/** Lists in LAX Admin that staff can save views for. Anything else is rejected. */`

**`packages/shop-contracts/src/admin-stock-location.ts`**

- L4 · related · `* Stock location in LAX Admin: the list of places an original can physically be, and where each`

**`packages/shop-contracts/src/admin-zoho-mirror.ts`**

- L3 · related · `/** The records LAX Admin can ask about: a Shop order, or an artwork in the register. */`

**`packages/shop-contracts/src/artist-applications.ts`**

- L9 · related · `* application…', reached from lax.art and LAX Account) and the staff routes in LAX Admin.`
- L201 · related · `// LAX Admin`

**`packages/shop-contracts/src/delivery-quote-staff.ts`**

- L4 · related · `* LAX Admin › Orders › Delivery quotes: the requests buyers have sent for delivery outside the UK,`

**`packages/shop-contracts/src/delivery-regions.ts`**

- L49 · related · `/** What LAX Admin shows: the same, and the choices for the restricted list. */`

**`packages/shop-contracts/src/edition-run-admin.ts`**

- L7 · related · `* The shapes match the shop domain's 'EditionRunSpec' and 'EditionFacts', so LAX Admin can build`
- L61 · related · `* The open run as LAX Admin sent it before the collector share: the artist's percent, LAX`
- L105 · related · `* Sent by LAX Admin before the cumulative apportionment, instead of 'quantity'. Still`
- L585 · related · `* holds for them). The next batch is apportioned from these, so LAX Admin can show it first.`

**`packages/shop-contracts/src/framing-admin.ts`**

- L4 · related · `* LAX Admin's framing catalogue: ready-made framing options (frame, mount, glazing), each priced`

**`packages/shop-contracts/src/home-features-admin.ts`**

- L4 · related · `* LAX Admin's Featured on home: the ordered prints, artists and categories the Shop home (and,`

**`packages/shop-contracts/src/staff-step-up.ts`**

- L5 · related · `* in. shop-api enforces it on the routes below; the LAX Admin BFF checks the same list first so`

**`packages/shop-domain/src/delivery-regions.ts`**

- L5 · address · `* Where LAX Shop delivers and how it is priced, as lax.bid/shipping tells it: four regions with a`
- L38 · address · `/** lax.bid/shipping's lead times; the UK keeps the fixed price checkout charges today. */`
- L221 · related · `* LAX Admin as staff type, shop-api on save. The UK's price cannot change here yet: checkout`
- L272 · related · `/** "5 to 10", the way the delivery page and LAX Admin say a span of working days. */`

**`packages/shop-domain/src/edition-facts.ts`**

- L405 · case · `if (certificate.form === "digital") return "in your LAX Account";`
- L407 · case · `return certificate.form === "both" ? '${paper}, with a digital copy in your LAX Account' : paper;`

**`packages/shop-domain/src/edition-run.ts`**

- L198 · domain-name · `"Buyer prints need an original on lax.art. Link the original or set buyers to 0",`
- L455 · related · `/** What LAX Admin says about a print made from the collector's part of an open run. */`

**`packages/shop-domain/src/framing.ts`**

- L6 · related · `* working days. Staff keep the catalogue in LAX Admin; each edition chooses which options to offer.`

**`packages/shop-domain/src/gallery-sale.ts`**

- L2 · related · `* A print sold in person in the gallery and recorded by staff in LAX Admin (design:`

**`packages/shop-domain/src/guest-lead.ts`**

- L15 · domain-name · `art_enquiry: "lax.art enquiry",`

**`packages/shop-domain/src/home-features.ts`**

- L9 · related · `* The home lists staff curate in LAX Admin's Featured on home: the prints the Shop home release`
- L58 · related · `* every record past the slot's limit. LAX Admin runs this as staff edit, shop-api again on save.`
- L172 · related · `* newest edition that can lead. It is read from the same roles LAX Admin shows, so the admin`

**`packages/shop-domain/src/release-alert.ts`**

- L12 · case · `"We'll email you when LAX Shop releases new editions. At most one email a day. You can stop at any time.";`

**`packages/shop-domain/src/staff-capabilities.ts`**

- L119 · related · `/** LAX Admin's staff roles. 'shop_admin' is the Administrator. Mirrors 'shop_staff_role'. */`

**`packages/shop-domain/src/staff-role-migration.ts`**

- L9 · related · `* The roles each person's single LAX Admin role becomes when people can hold several. Catalogue`

**`packages/shop-portal/src/vm/payout-account.vm.ts`**

- L24 · domain-name · `"Add your details and bank account once to receive payouts from lax.art and shop.lax.art. " +`
- L24 · address · `"Add your details and bank account once to receive payouts from lax.art and shop.lax.art. " +`
- L25 · domain-name · `"This is separate from any LAX.bid payout account.",`

**`packages/types/src/admin-accounting.ts`**

- L67 · domain-name · `lax_art: "lax.art",`

**`packages/types/src/admin-routes.ts`**

- L134 · related · `* Link targets in LAX Admin (the Shop and lax.art staff app), which has its own origin. These are`

**`packages/types/src/atg.ts`**

- L165 · domain-name · `blockers.push("This sale is published on lax.bid. Unpublish it there first.");`
- L229 · related · `/** The sale's page on LAX Auctions, entered by staff; null when none is set. */`
- L360 · related · `/** The sale's page on LAX Auctions, entered by staff; null when none is set. */`
- L487 · address · `"Bidding happens on LAX Auctions (auctions.lax.bid), run by ATG. Publish, cancel and delete are done on ATG.";`
- L487 · related · `"Bidding happens on LAX Auctions (auctions.lax.bid), run by ATG. Publish, cancel and delete are done on ATG.";`
- L499 · domain-name · `label: "lax.bid",`
- L500 · domain-name · `description: "Bidding happens on lax.bid. ATG push and publish are disabled for this sale.",`
- L513 · domain-name · `"The ATG auction closed with nothing sold. The sale is free to publish on lax.bid.",`
- L543 · domain-name · `label: "lax.bid",`
- L544 · domain-name · `description: "This lot sells on lax.bid with the rest of its sale.",`
- L553 · address · `description: "This lot is listed on the ATG White Label (auctions.lax.bid).",`

**`packages/types/src/lax-staff-platforms.ts`**

- L6 · related · `* LAX Admin's staff roles, in the order screens list them. 'shop_admin' is the Administrator.`
- L70 · related · `summary: "Runs LAX Admin: full access, including settings and edition corrections.",`
- L100 · related · `label: "LAX Admin",`
- L187 · related · `* needs a Bid staff role; LAX Admin needs a Shop staff role. A role a platform no longer knows`

**`packages/types/src/role-policy/lax-admin-role-rules.ts`**

- L12 · related · `/** LAX Admin's Administrator: holds every capability, and the roster must always keep one. */`
- L17 · related · `* the other administrator would leave LAX Admin without one within days. Such a grant is not`
- L28 · related · `* Roles one person may not hold at the same time in LAX Admin. Each rule reads both ways. Add a`
- L50 · related · `/** LAX Admin's role rules, from the engine Bid admin uses with its own table. */`
- L62 · related · `/** Known LAX Admin roles only, each once, in catalogue order. */`
- L71 · related · `/** The LAX Admin roles in force at 'now', each once, in catalogue order. */`
- L87 · related · `/** The LAX Admin roles among 'grants', in catalogue order. */`

**`packages/types/src/role-policy/staff-role-assignment-rules.ts`**

- L28 · related · `* enough: someone who holds only LAX Admin roles has no Bid staff profile and reads as a client,`
- L29 · related · `* so the account also counts as staff when it holds any Bid staff role or any LAX Admin`

**`packages/types/src/role-policy/staff-role-assignment.ts`**

- L6 · related · `* the admin's role set: Bid's by default, LAX Admin's for its own assignments.`

**`packages/types/src/role-policy/staff-role-rule-engine.ts`**

- L11 · related · `* active administrator. Bid and LAX Admin each build one engine from their table, so a new rule`

**`packages/types/src/sale.ts`**

- L174 · related · `/** With 'sellingPlatform: "atg"': the sale's page on LAX Auctions, when staff have entered it. */`

**`packages/types/src/zoho-mirror.ts`**

- L6 · related · `* writes these and LAX Admin's "Mirrored to Zoho" read interprets them, so both import them from`
- L138 · related · `* The listing consumer's events that LAX Admin can tie to one artwork from the register alone: the`

**`packages/ui/src/lax/index.ts`**

- L2 · related · `* The LAX system primitives: one set of elements for the staff tools (LAX Admin, Bid admin) and`

**`packages/ui/src/time/time-chip-panel.tsx`**

- L7 · case · `account: "your choice in LAX Account",`

**`packages/validators/src/atg-white-label-link.ts`**

- L2 · related · `* Links into LAX Auctions, the auction platform's white-label site. One place decides which`
- L9 · related · `/** Where LAX Auctions lives when an environment does not name another host. */`
- L10 · address · `export const ATG_DEFAULT_WHITE_LABEL_URL = "https://auctions.lax.bid";`

**`packages/validators/src/auctions-sign-in.ts`**

- L15 · related · `* Bid's rules for the details LAX shares when a person signs in to LAX Auctions (the auction`

**`packages/validators/src/onsite-event.ts`**

- L8 · address · `* (e.g. 'event.lax.bid/pass/:token', '/events/:slug'). An event slug matching`

**`packages/validators/src/staff-roles.ts`**

- L23 · related · `/** Give a person one more LAX Admin role, until removed or until 'endsAt'. */`
- L30 · related · `/** End a LAX Admin role a person holds, now. */`

**`packages/validators/src/user.ts`**

- L8 · case · `const PHONE_MANAGED_MESSAGE = "Phone is managed in LAX Account";`

## A3. Page titles and metadata (108 occurrences)


**`apps/account/src/app/account/alerts/page.tsx`**

- L15 · case · `export const metadata: Metadata = { title: "Email alerts · LAX Account" };`

**`apps/account/src/app/account/email-change/page.tsx`**

- L10 · case · `title: "Confirm your email change · LAX Account",`

**`apps/account/src/app/account/help/page.tsx`**

- L13 · case · `export const metadata: Metadata = { title: "Help · LAX Account" };`

**`apps/account/src/app/account/page.tsx`**

- L29 · case · `export const metadata: Metadata = { title: "Home · LAX Account" };`

**`apps/account/src/app/account/portfolio/[product]/[id]/page.tsx`**

- L16 · case · `export const metadata: Metadata = { title: "Work · LAX Account" };`

**`apps/account/src/app/account/portfolio/money/page.tsx`**

- L18 · case · `export const metadata: Metadata = { title: "Money · LAX Account" };`

**`apps/account/src/app/account/portfolio/page.tsx`**

- L22 · case · `export const metadata: Metadata = { title: "Portfolio · LAX Account" };`

**`apps/account/src/app/account/privacy/download/page.tsx`**

- L23 · case · `export const metadata: Metadata = { title: "Download your data · LAX Account" };`

**`apps/account/src/app/account/privacy/page.tsx`**

- L19 · case · `export const metadata: Metadata = { title: "Notifications and privacy · LAX Account" };`

**`apps/account/src/app/account/profile/page.tsx`**

- L24 · case · `export const metadata: Metadata = { title: "Personal details · LAX Account" };`

**`apps/account/src/app/account/security/delete/page.tsx`**

- L14 · case · `export const metadata: Metadata = { title: "Delete your account · LAX Account" };`

**`apps/account/src/app/account/security/page.tsx`**

- L32 · case · `export const metadata: Metadata = { title: "Password and security · LAX Account" };`

**`apps/account/src/app/account/selling/application/page.tsx`**

- L17 · case · `export const metadata: Metadata = { title: "Your artist application · LAX Account" };`

**`apps/account/src/app/account/selling/artworks/page.tsx`**

- L13 · case · `export const metadata: Metadata = { title: "Your artworks · LAX Account" };`

**`apps/account/src/app/account/selling/editions/page.tsx`**

- L17 · case · `export const metadata: Metadata = { title: "Editions you can sell on LAX Shop · LAX Account" };`

**`apps/account/src/app/account/selling/payouts/page.tsx`**

- L19 · case · `export const metadata: Metadata = { title: "Payouts · LAX Account" };`

**`apps/account/src/app/account/selling/sales/page.tsx`**

- L18 · case · `export const metadata: Metadata = { title: "Sales · LAX Account" };`

**`apps/account/src/app/account/selling/sales/statement-unavailable/page.tsx`**

- L10 · case · `export const metadata: Metadata = { title: "Statement unavailable · LAX Account" };`

**`apps/account/src/app/layout.tsx`**

- L12 · case · `title: "LAX Account",`
- L14 · domain-name · `"One LAX Account for LAX Bid, LAX Shop and lax.art. Manage your details, password and two-step verification.",`
- L14 · case · `"One LAX Account for LAX Bid, LAX Shop and lax.art. Manage your details, password and two-step verification.",`

**`apps/account/src/app/not-found.tsx`**

- L7 · case · `export const metadata: Metadata = { title: "Page not found · LAX Account" };`

**`apps/account/src/lib/step-up-complete.ts`**

- L68 · case · `ok: { title: "You can close this window", lead: "Carry on in LAX Account." },`

**`apps/account/src/server/domain/account-alerts.vm.ts`**

- L43 · case · `"bid.new_sales": { title: "New sales", description: "When LAX Bid announces a sale" },`
- L52 · case · `"shop.releases": { title: "New editions", description: "When LAX Shop releases an edition" },`

**`apps/art/src/app/alerts/stop/page.tsx`**

- L70 · domain-name · `title={'Stop lax.art emails to ${preview.preview.maskedEmail}?'}`

**`apps/art/src/app/art-hub/page.tsx`**

- L30 · domain-name · `title: "Art Hub | lax.art",`

**`apps/art/src/app/artists/(index)/page.tsx`**

- L25 · domain-name · `title: letter ? 'Artists: ${letter} | lax.art' : "Artists | lax.art",`

**`apps/art/src/app/collector-hub/(index)/page.tsx`**

- L14 · domain-name · `title: "Collecting | lax.art",`

**`apps/art/src/app/contact/page.tsx`**

- L10 · domain-name · `title: "Contact | lax.art",`

**`apps/art/src/app/exhibitions/(index)/page.tsx`**

- L18 · domain-name · `title: "Exhibitions | lax.art",`

**`apps/art/src/app/exhibitions/[slug]/page.tsx`**

- L34 · domain-name · `title: '${exhibition.title} | lax.art',`

**`apps/art/src/app/for-artists/page.tsx`**

- L12 · domain-name · `title: "For artists | lax.art",`

**`apps/art/src/app/help/page.tsx`**

- L15 · domain-name · `title: "Help centre | lax.art",`

**`apps/art/src/app/layout.tsx`**

- L33 · domain-name · `title: "lax.art",`
- L38 · domain-name · `title: "lax.art",`
- L41 · domain-name · `siteName: "lax.art",`
- L98 · domain-name · `productName="lax.art"`

**`apps/art/src/app/preview/[token]/page.tsx`**

- L15 · domain-name · `title: "Draft preview | lax.art",`

**`apps/art/src/app/search/page.tsx`**

- L16 · domain-name · `title: "Search | lax.art",`

**`apps/art/src/app/stories/artists/page.tsx`**

- L5 · domain-name · `title: "Artist stories and films | lax.art",`

**`apps/art/src/app/stories/page.tsx`**

- L5 · domain-name · `title: "All stories | lax.art",`

**`apps/art/src/app/stories/podcast/page.tsx`**

- L5 · domain-name · `title: "LAX's Podcast | lax.art",`

**`apps/art/src/app/stories/press/page.tsx`**

- L5 · domain-name · `title: "Press | lax.art",`

**`apps/art/src/app/visit/(index)/page.tsx`**

- L19 · domain-name · `title: "Visit | lax.art",`

**`apps/art/src/app/visit/[slug]/page.tsx`**

- L37 · domain-name · `title: '${venue.name} | Visit | lax.art',`

**`apps/art/src/components/editorial/art-editorial-page-view.tsx`**

- L108 · domain-name · `return { title: '${fallbackTitle} | lax.art', robots: { index: false, follow: false } };`

**`apps/art/src/components/home/art-home-page.tsx`**

- L39 · domain-name · `title: "London Art Gallery | Original Art for Sale | lax.art",`

**`apps/art/src/lib/account/account-nav.vm.ts`**

- L93 · case · `title: "Manage your details in LAX Account",`

**`apps/art/src/lib/art-private-page-metadata.ts`**

- L11 · domain-name · `title: '${title} | lax.art',`

**`apps/art/src/lib/catalogue/artworks-page.composer.ts`**

- L80 · domain-name · `return { title: '${artworkCataloguePageTitle(state)} | lax.art', canonical: "/artworks" };`

**`apps/art/src/lib/seo/art-indexing.ts`**

- L5 · identifier · `export const ART_PRODUCTION_HOSTS: ReadonlySet<string> = new Set(["www.thelax.art", "lax.art"]);`

**`apps/art/src/lib/seo/legacy-redirects.json`**

- L905 · address · `"/prev-auction": "https://lax.bid/archive",`

**`apps/art/src/lib/seo/seo-metadata.ts`**

- L3 · domain-name · `const BRAND_SUFFIX = " | lax.art";`

**`apps/art/src/lib/seo/thelax-art-redirects.json`**

- L6504 · address · `"to": "https://lax.bid/archive",`

**`apps/event/src/apply-event-seo.ts`**

- L32 · address · `/** Hub landing SEO for event.lax.bid/ */`

**`apps/shop-api/src/app.ts`**

- L328 · case · `title: "LAX Shop API",`

**`apps/shop-api/src/infrastructure/seed/editorial-showcase-seed.ts`**

- L626 · domain-name · `title: "Welcome to lax.art",`

**`apps/shop/src/app/artists/[slug]/page.tsx`**

- L37 · case · `title: "Artist not found | LAX Shop",`
- L44 · case · `title: 'Editions by ${artist.name} | LAX Shop',`
- L50 · case · `title: "Artist | LAX Shop",`

**`apps/shop/src/app/artworks/(hub)/page.tsx`**

- L35 · case · `title: '${CATALOGUE_TITLE} | LAX Shop',`

**`apps/shop/src/app/artworks/[slug]/page.tsx`**

- L75 · case · `return { title: "Artwork not found | LAX Shop", robots: { index: false, follow: false } };`
- L80 · case · `title: '${artwork.title} | LAX Shop',`
- L91 · case · `return { title: "Artwork | LAX Shop", robots: { index: false, follow: false } };`

**`apps/shop/src/app/categories/(index)/page.tsx`**

- L10 · case · `title: "Categories | LAX Shop",`
- L22 · case · `<ShopCatalogueHub title="Categories" description="Explore the LAX Shop catalogue by category.">`

**`apps/shop/src/app/categories/[slug]/page.tsx`**

- L23 · case · `title: "Category not found | LAX Shop",`
- L28 · case · `title: '${category.label} | LAX Shop',`
- L34 · case · `title: "Category | LAX Shop",`

**`apps/shop/src/app/layout.tsx`**

- L49 · case · `title: "LAX Shop",`
- L54 · case · `title: "LAX Shop",`
- L57 · case · `siteName: "LAX Shop",`
- L61 · case · `title: "LAX Shop",`
- L114 · case · `productName="LAX Shop"`

**`apps/shop/src/app/page.tsx`**

- L7 · case · `title: "Limited editions and prints | LAX Shop",`

**`apps/shop/src/components/policies/shop-policy-route.tsx`**

- L41 · case · `title: '${document.title} | LAX Shop',`

**`apps/shop/src/lib/seo/shop-indexing.ts`**

- L4 · address · `export const SHOP_PRODUCTION_HOSTS: ReadonlySet<string> = new Set(["shop.lax.art"]);`

**`apps/shop/src/lib/shop-private-page-metadata.ts`**

- L11 · case · `title: '${title} | LAX Shop',`

**`apps/web/src/app/(client)/layout.tsx`**

- L53 · case · `title: { default: "Bid", template: "%s · LAX Bid" },`

**`apps/web/src/app/(marketing)/about/page.tsx`**

- L39 · case · `title="About LAX Bid"`

**`apps/web/src/app/(marketing)/buy/page.tsx`**

- L20 · case · `title: "Buying at LAX Bid",`
- L39 · case · `title="Buying at LAX Bid"`

**`apps/web/src/app/(marketing)/terms/page.tsx`**

- L45 · case · `title: "1. Role of LAX Bid",`

**`apps/web/src/app/dev/cover/page.tsx`**

- L19 · case · `{ title: "LAX Bid", fixtures: BID_COVER_FIXTURES },`
- L20 · case · `{ title: "LAX Shop", fixtures: SHOP_COVER_FIXTURES },`

**`apps/web/src/components/dashboard/settings-inset-nav.tsx`**

- L91 · case · `title="LAX Account"`

**`apps/web/src/components/marketing/lot-quick-look/catalog-lot-card-extras.tsx`**

- L19 · related · `// Watching a lot run on ATG does nothing here: its clock and bids are on LAX Auctions.`

**`apps/web/src/lib/auth/auctions-sign-in-notices.ts`**

- L34 · related · `title: "Staff accounts can't bid on LAX Auctions",`
- L46 · related · `title: "This account can't be used on LAX Auctions",`
- L51 · related · `title: "Your email is too long for LAX Auctions",`
- L60 · related · `title: "We can't sign you in to LAX Auctions right now",`

**`apps/web/src/lib/catalog/atg-catalog-display.ts`**

- L23 · related · `* A sale run on ATG is an online sale to every visitor: it is bid on at LAX Auctions, never in a`

**`apps/web/src/lib/legal/conditions-of-business-part-c.ts`**

- L30 · case · `title: "21. Appointment of LAX Bid",`

**`packages/branding/src/page-metadata.ts`**

- L17 · related · `/** A product with a browser tab of its own: the four client products and LAX Admin. */`
- L22 · related · `admin: "LAX Admin",`

**`packages/persistence/src/repositories/drizzle-admin-work-items.reader.ts`**

- L819 · case · `title: "Register says this artwork is in a LAX Bid sale, but the lot isn't live",`

**`packages/shop-portal/src/vm/payout-account.vm.ts`**

- L22 · domain-name · `title: "Set up your lax.art and LAX Shop payout account",`
- L22 · case · `title: "Set up your lax.art and LAX Shop payout account",`

**`scripts/seo/lib/legacy-thelax-gold-list.mjs`**

- L73 · domain-name · `if (host !== "thelax.art" && host !== "lax.art") return null;`

**`scripts/seo/verify-legacy-redirects.mjs`**

- L12 · address · `*    '--base-url https://www.thelax.art --canonical-origin https://lax.art'; destinations are`
- L18 · address · `*     [--base-url https://test-art.lax.bid] [--host www.thelax.art]`
- L79 · address · `args["base-url"] ?? (hostMove ? "https://www.thelax.art" : "https://test-art.lax.bid"),`
- L84 · address · `(hostMove ? "https://lax.art" : hostOverride ? 'https://${hostOverride}' : baseUrl.origin),`

## A4. Emails (138 occurrences)


**`packages/branding/src/email-subjects.ts`**

- L5 · case · `passwordChanged: "Your LAX Account password was changed",`
- L6 · case · `twoFactorEnabled: "Two-step verification was turned on for your LAX Account",`
- L7 · case · `twoFactorDisabled: "Two-step verification was turned off for your LAX Account",`
- L9 · case · `backupCodesRegenerated: "New backup codes were created for your LAX Account",`
- L10 · case · `accountDeletionRequested: "Your LAX Account is scheduled for deletion",`
- L11 · case · `accountDeletionReminder: "Your LAX Account will be deleted next week",`
- L12 · case · `accountDeletionHeld: "Your LAX Account deletion is on hold",`
- L13 · case · `accountDeletionCompleted: "Your LAX Account was deleted",`
- L14 · case · `accountDeletionCancelled: "Deletion of your LAX Account was cancelled",`
- L17 · case · `emailChanged: "The email address on your LAX Account was changed",`
- L21 · case · `phoneVerified: "A phone number was verified on your LAX Account",`
- L22 · case · `signInMethodAdded: "A way to sign in was added to your LAX Account",`
- L23 · case · `signInMethodRemoved: "A way to sign in was removed from your LAX Account",`
- L24 · case · `unconfirmedPasswordRemoved: "We secured your LAX Account",`
- L25 · case · `phoneRemoved: "The phone number on your LAX Account was removed",`
- L26 · case · `newDeviceLogin: "New sign-in to your LAX Account",`

**`packages/branding/src/email.ts`**

- L39 · case · `export const EMAIL_ACCOUNT_LOCKUP_ALT = "LAX Account";`

**`packages/email/src/alert-emails.ts`**

- L14 · case · `subject: "Confirm your LAX Bid sale alerts",`
- L17 · case · `"Confirm that you want an email when LAX Bid announces a new sale. At most one email a day.",`
- L19 · case · `sourceName: "LAX Bid sale alerts form",`
- L23 · case · `subject: "Confirm your LAX Shop release alerts",`
- L26 · case · `"Confirm that you want an email when LAX Shop releases new editions. At most one email a day.",`
- L28 · case · `sourceName: "LAX Shop release alerts form",`
- L32 · domain-name · `subject: "Confirm your lax.art alerts",`
- L35 · domain-name · `"Confirm that you want an email when new work arrives on lax.art. At most one email a day.",`
- L37 · domain-name · `sourceName: "lax.art alerts form",`

**`packages/email/src/components/SecurityNotice.tsx`**

- L70 · case · `from your LAX Account security page.`
- L76 · case · `Secure your account straight away. Sign in to your LAX Account, open Security, then sign`

**`packages/email/src/components/ZoneNoteLine.tsx`**

- L10 · case · `{note.city} time comes from your LAX Account.{" "}`

**`packages/email/src/template-labels.ts`**

- L133 · domain-name · `"art-general-enquiry-alert": "lax.art enquiry alert (staff)",`
- L134 · domain-name · `"art-enquiry-received": "lax.art enquiry received",`

**`packages/email/src/templates/2fa-disabled.tsx`**

- L12 · case · `preview="Two-step verification was turned off for your LAX Account."`
- L16 · case · `Two-step verification was turned off for your LAX Account. Your account is now protected by`

**`packages/email/src/templates/2fa-enabled.tsx`**

- L12 · case · `preview="Two-step verification is now on for your LAX Account."`
- L16 · case · `Two-step verification was turned on for your LAX Account. From now on, signing in needs a`

**`packages/email/src/templates/2fa-reset-by-support.tsx`**

- L14 · case · `preview="LAX support reset two-step verification on your LAX Account."`
- L18 · case · `LAX support reset two-step verification on your LAX Account, and every device was signed`

**`packages/email/src/templates/access-invite.tsx`**

- L11 · case · `? '${vars.orgName} on LAX Bid'`

**`packages/email/src/templates/account-activation.tsx`**

- L6 · case · `export const subject = "Activate your LAX Account";`
- L22 · case · `Click the button below to activate your LAX Account. You&apos;ll confirm on a secure page,`

**`packages/email/src/templates/account-deletion-cancelled.tsx`**

- L14 · case · `preview="The request to delete your LAX Account was cancelled."`
- L18 · case · `The request to delete your LAX Account was cancelled. Your account and your details stay as`

**`packages/email/src/templates/account-deletion-completed.tsx`**

- L16 · case · `preview={'Your LAX Account was deleted on ${erasedOnDisplay}.'}`
- L20 · case · `As you asked, we deleted your LAX Account on {erasedOnDisplay}. We erased your name, email`
- L22 · domain-name · `Bid, LAX Shop and lax.art.`
- L22 · case · `Bid, LAX Shop and lax.art.`

**`packages/email/src/templates/account-deletion-reminder.tsx`**

- L21 · case · `preview={'Your LAX Account will be deleted on ${effectiveDateDisplay} unless you cancel.'}`
- L26 · case · `You asked us to delete your LAX Account. In {daysLeft} {daysLeft === 1 ? "day" : "days"}, on{" "}`

**`packages/email/src/templates/account-deletion-requested.tsx`**

- L25 · case · `preview={'Your LAX Account will be deleted on ${effectiveDateDisplay} unless you cancel.'}`
- L30 · case · `We received a request to delete your LAX Account. Your personal details will be erased on{" "}`
- L50 · case · `your password from your LAX Account security page.`

**`packages/email/src/templates/account-exists.tsx`**

- L6 · case · `export const subject = "You already have a LAX Account";`
- L17 · case · `preview="You already have a LAX Account. Sign in, or reset your password."`
- L18 · case · `title="You already have a LAX Account"`
- L22 · case · `Someone tried to create a LAX Account with this email address, and you already have one.`

**`packages/email/src/templates/account-setup.tsx`**

- L6 · case · `export const subject = "Finish setting up your LAX Account";`

**`packages/email/src/templates/admin-impersonation-notice.tsx`**

- L24 · case · `preview={'LAX Bid support is reviewing ${entityName}.'}`
- L29 · case · `{adminDisplayName} from LAX Bid support is reviewing your organisation account{" "}`

**`packages/email/src/templates/art-artist-application-welcome.tsx`**

- L22 · case · `ready: sign in with the same LAX Account you applied with.`
- L26 · domain-name · `touch about your profile on lax.art and the works to show first.`

**`packages/email/src/templates/art-enquiry-received.tsx`**

- L31 · case · `"We point you to the right route: collectors sell through LAX Bid, and artists apply to be represented.",`

**`packages/email/src/templates/art-general-enquiry-alert.tsx`**

- L7 · domain-name · `export const subject = ({ topicLabel }: Vars) => 'New lax.art enquiry: ${topicLabel}';`
- L22 · domain-name · `eyebrow="lax.art enquiry"`

**`packages/email/src/templates/backup-codes-regenerated.tsx`**

- L14 · case · `preview="New backup codes were created for your LAX Account."`
- L18 · case · `A new set of backup codes was created for your LAX Account. Your old backup codes no longer`

**`packages/email/src/templates/bid-enquiry-received.tsx`**

- L37 · case · `sell: "LAX Bid specialists",`
- L38 · case · `buy: "LAX Bid specialists",`
- L39 · case · `general: "The LAX Bid team",`
- L64 · domain-name · `footerReason="You are receiving this because you sent an enquiry on lax.bid."`

**`packages/email/src/templates/bid-invoice-issued.tsx`**

- L8 · case · `export const subject = (vars: Vars) => 'Your invoice ${vars.invoiceNumber} from LAX Bid';`

**`packages/email/src/templates/change-email.tsx`**

- L39 · case · `We received a request to change your LAX Account email from {oldEmail} to {newEmail}.`

**`packages/email/src/templates/data-export-ready.tsx`**

- L28 · case · `The copy of your data you asked for is ready. Sign in to LAX Account to download it. For`

**`packages/email/src/templates/data-export-requested.tsx`**

- L18 · case · `A copy of the data LAX holds about you was requested from your LAX Account. We are preparing`
- L19 · case · `it now and will email you again when it is ready to download from LAX Account.`

**`packages/email/src/templates/email-changed.tsx`**

- L17 · case · `preview="The email address on your LAX Account was changed."`
- L26 · case · `? "This address is now the email address for a LAX Account. Sign-in links and security notices will come here."`
- L27 · case · `: "The email address on your LAX Account was changed. Sign-in links and security notices now go to the new address, and this address no longer signs in to the a`

**`packages/email/src/templates/invite.tsx`**

- L6 · case · `export const subject = "You're invited to LAX Bid";`
- L26 · case · `preview="Accept your LAX Bid invitation."`
- L31 · case · `{inviterName || "The LAX Bid team"} invited you to join LAX Bid`

**`packages/email/src/templates/new-device-login.tsx`**

- L22 · case · `preview="Your LAX Account was signed in to from a device we haven't seen recently."`
- L26 · case · `Your LAX Account was signed in to from a browser or device we haven't seen on your account`

**`packages/email/src/templates/oauth-account-reset-attempt.tsx`**

- L14 · case · `return 'Sign in with ${PROVIDER_LABEL[provider]} for your LAX Account';`
- L34 · case · `We received a request to reset the password for your LAX Account, but this account was`

**`packages/email/src/templates/organisation-membership-notices.tsx`**

- L34 · case · `can no longer bid, sell or see its pages in LAX Bid. Bids you already placed for it stay in`
- L48 · case · `Open LAX Bid`

**`packages/email/src/templates/organisation-team-notices.tsx`**

- L106 · case · `your LAX Account. It adds a code from your phone when you sign in, so nobody else can bid,`

**`packages/email/src/templates/password-changed-sessions-not-revoked.tsx`**

- L21 · case · `Your LAX Account password was changed successfully. We could not sign out your other active`

**`packages/email/src/templates/password-changed.tsx`**

- L12 · case · `preview="Your LAX Account password was changed."`
- L16 · case · `The password for your LAX Account was changed. It signs you in to LAX Bid, LAX Shop and`
- L17 · domain-name · `lax.art.`

**`packages/email/src/templates/phone-removed.tsx`**

- L15 · case · `preview="The phone number on your LAX Account was removed."`
- L20 · case · `The phone number on your LAX Account was removed. You can add a number again at any time`

**`packages/email/src/templates/phone-verified.tsx`**

- L15 · case · `preview="A phone number was verified on your LAX Account."`
- L20 · case · `A phone number was verified on your LAX Account. If you already had a number saved, this one`

**`packages/email/src/templates/reset-password.tsx`**

- L6 · case · `export const subject = "Reset your LAX Account password";`
- L22 · case · `<TextBlock>We received a request to reset the password for your LAX Account.</TextBlock>`

**`packages/email/src/templates/shop-artwork-enquiry-alert.tsx`**

- L7 · domain-name · `const STOREFRONT_LABEL = { shop: "Shop", art: "lax.art" } as const;`

**`packages/email/src/templates/shop-cancellation-confirmed.tsx`**

- L6 · case · `export const subject = "Your LAX Shop cancellation is confirmed";`

**`packages/email/src/templates/shop-dispatch-notice.tsx`**

- L6 · case · `export const subject = "Your LAX Shop order is on its way";`

**`packages/email/src/templates/shop-edition-available-notify.tsx`**

- L21 · case · `preview={'An edition of ${work} is available again in LAX Shop.'}`
- L23 · case · `footerReason="You asked LAX Shop to email you once if an edition of this work became available again. This is that email; we will not write about it again."`
- L30 · case · `An edition of {work} can be bought again in LAX Shop. Editions are sold to whoever checks`

**`packages/email/src/templates/shop-guest-order-link.tsx`**

- L6 · case · `export const subject = "Your link to your LAX Shop order";`

**`packages/email/src/templates/shop-invoice-issued.tsx`**

- L8 · case · `export const subject = (vars: Vars) => 'Your invoice ${vars.invoiceNumber} from LAX Shop';`

**`packages/email/src/templates/shop-order-receipt.tsx`**

- L6 · case · `export const subject = "Your LAX Shop order confirmation";`

**`packages/email/src/templates/shop-print-swapped.tsx`**

- L5 · case · `export const subject = "Your LAX Shop print is a different number";`

**`packages/email/src/templates/shop-production-started.tsx`**

- L5 · case · `export const subject = "Your LAX Shop print is in production";`

**`packages/email/src/templates/shop-refund-issued.tsx`**

- L6 · case · `export const subject = "Your LAX Shop refund";`

**`packages/email/src/templates/shop-release-alert-confirm.tsx`**

- L6 · case · `export const subject = "Confirm your LAX Shop release alerts";`
- L17 · case · `preview="Confirm to hear when LAX Shop releases a new edition."`
- L19 · case · `footerReason="You are receiving this because this address was entered on the LAX Shop release alerts form. If it was not you, ignore this email and nothing will`
- L24 · case · `Confirm that you want an email each time LAX Shop releases a new edition. Until you do, we`

**`packages/email/src/templates/shop-release-alert.tsx`**

- L20 · case · `preview={'${work} is now available in LAX Shop.'}`
- L22 · case · `footerReason="You asked LAX Shop to email you when a new edition is released."`
- L27 · case · `{work} has been released in LAX Shop. Editions are sold to whoever checks out first.`

**`packages/email/src/templates/sign-in-link.tsx`**

- L6 · case · `export const subject = "Your LAX Account sign-in link";`
- L22 · case · `Click the button below to sign in to LAX Account. This link expires in {expirationMinutes}{" "}`

**`packages/email/src/templates/sign-in-method-added.tsx`**

- L17 · case · `preview={'${named} was added as a way to sign in to your LAX Account.'}`
- L21 · case · `{named} was added to your LAX Account. You can now use it to sign in, alongside the methods`

**`packages/email/src/templates/sign-in-method-removed.tsx`**

- L22 · case · `preview={'${named} was removed as a way to sign in to your LAX Account.'}`
- L26 · case · `{named} was removed from your LAX Account. Every other device was signed out. You can still`

**`packages/email/src/templates/staff-email-change-cancelled-notice.tsx`**

- L15 · case · `preview="A pending change of your LAX Account email address was cancelled by LAX staff."`

**`packages/email/src/templates/staff-email-change-confirm.tsx`**

- L22 · case · `preview="Confirm this address to finish moving your LAX Account here."`
- L27 · case · `LAX client services have started moving your LAX Account from {oldEmail} to this address (`

**`packages/email/src/templates/staff-email-change-notice.tsx`**

- L16 · case · `preview="LAX client services are changing the email address on your LAX Account."`
- L21 · case · `At your request, LAX client services are changing the email address on your LAX Account to`

**`packages/email/src/templates/types/admin.ts`**

- L75 · related · `/** The admin the role belongs to ("Bid", "LAX Admin"); Bid when absent. */`
- L86 · related · `/** The admin the role belongs to ("LAX Admin"). */`

**`packages/email/src/templates/unconfirmed-password-removed.tsx`**

- L16 · case · `title="We secured your LAX Account"`

**`packages/email/src/templates/verify-email.tsx`**

- L6 · case · `export const subject = "Verify your LAX Account email";`
- L22 · case · `<TextBlock>If you did not create a LAX Account, you can ignore this email.</TextBlock>`

**`packages/email/src/templates/welcome.tsx`**

- L7 · case · `export const subject = "Welcome to LAX Account";`
- L14 · case · `preview="Your LAX Account is ready."`
- L18 · case · `<TextBlock>Your email is verified and your LAX Account is ready to use.</TextBlock>`

## A5. Legal, entity and privacy text (139 occurrences)


**`apps/account/src/server/domain/account-privacy.vm.ts`**

- L25 · domain-name · `subtitle: "Alerts from LAX Bid, LAX Shop and lax.art",`
- L25 · case · `subtitle: "Alerts from LAX Bid, LAX Shop and lax.art",`
- L35 · domain-name · `"Deleting your account permanently removes it and your personal data, in line with applicable law. We check LAX Bid, LAX Shop and lax.art first, and you can can`
- L35 · case · `"Deleting your account permanently removes it and your personal data, in line with applicable law. We check LAX Bid, LAX Shop and lax.art first, and you can can`

**`apps/api/src/subject-export/categories/bidder-profile.category.ts`**

- L53 · related · `/** The three LAX Auctions facts, flat, each null when there is no record. */`

**`apps/web/src/app/(marketing)/legal/page.tsx`**

- L41 · case · `<p>Key policies for collectors using LAX Bid. {legalOperatorSentence("bid")}</p>`

**`apps/web/src/app/(marketing)/privacy/page.tsx`**

- L183 · case · `"selected marketing communications relating to LAX Bid and its associated services",`
- L190 · case · `"protecting buyers, sellers, and LAX Bid",`
- L268 · case · `You sign in to {SITE_NAME} with your LAX Account. {legalOperatorSentence("account")} This`
- L269 · case · `notice covers LAX Bid and the account details LAX Bid uses.`
- L371 · address · `<strong>Sales held on auctions.lax.bid and the-saleroom.</strong> Some of our sales are`
- L372 · address · `run on a platform provided by Auction Technology Group plc (ATG), at auctions.lax.bid and`
- L377 · address · `its website. If you sign in to auctions.lax.bid with your LAX account, we pass ATG your`
- L442 · address · `<code>https://gtm.lax.bid</code> (server-side GTM container <code>GTM-575HV8LQ</code>).`
- L556 · address · `<a href="mailto:complaints@lax.bid" className={MARKETING_PROSE_LINK}>`
- L557 · address · `complaints@lax.bid`

**`apps/web/src/app/(marketing)/terms/page.tsx`**

- L47 · case · `"Unless expressly agreed otherwise in writing, LAX Bid acts as agent for the seller. The contract of sale is formed directly between the seller and the buyer wh`
- L48 · case · `"LAX Bid may facilitate registration, bidding, cataloguing, marketing, invoicing, payment collection, logistics, documentation, and after-sale administration.",`
- L49 · case · `"LAX Bid does not take title to consigned property unless expressly stated in writing.",`
- L63 · case · `"LAX Bid may approve, refuse, suspend, or terminate access to the platform at its discretion.",`
- L70 · case · `"LAX Bid may conduct anti-money laundering, sanctions, fraud-prevention, source-of-funds, source-of-wealth, payment-risk, and ownership checks.",`
- L71 · case · `"LAX Bid may delay, suspend, cancel, or refuse any transaction, consignment, registration, bid, settlement, or release of property where verification is incompl`
- L86 · case · `"Nothing published by LAX Bid constitutes financial, investment, legal, tax, or professional advice.",`
- L88 · case · `"LAX Bid does not provide investment advice, tax advice, legal advice, regulated financial advice, or any assurance as to future value, resale price, liquidity,`
- L102 · case · `"To bid, buyers must register for an account and may be required to provide identification, payment details, billing information, delivery information, and any `
- L103 · case · `"LAX Bid may impose bidding limits, deposits, payment guarantees, additional verification, or approval requirements before allowing participation in an auction `
- L104 · case · `"LAX Bid may refuse, suspend, or revoke bidding access at its discretion.",`
- L120 · case · `"understand bids may not be withdrawn once submitted unless LAX Bid expressly permits this in writing",`
- L127 · case · `"The highest bid accepted by LAX Bid at the close of the auction will be the winning bid, subject to the reserve and any auction-specific conditions. Lots may h`
- L129 · case · `"LAX Bid may resolve bidding disputes, reject bids, re-open bidding, withdraw lots, correct errors, amend the auction process, or cancel a sale where it reasona`
- L135 · case · `"A binding contract of sale is formed between buyer and seller when the auction closes and the lot is sold to the highest accepted bidder, or when LAX Bid confi`
- L147 · address · `"an internet surcharge and VAT on it, for sales held on auctions.lax.bid and The Saleroom",`
- L155 · case · `'Unless stated otherwise, LAX Bid’s buyer’s premium is ${SITE_BUYERS_PREMIUM_STANDARD} on the hammer price up to ${SITE_BUYERS_PREMIUM_THRESHOLD} and ${SITE_BUY`
- L157 · address · `'Sales held on auctions.lax.bid and the-saleroom run on Auction Technology Group’s platform and follow that platform’s fee structure, which may differ from LAX `
- L157 · case · `'Sales held on auctions.lax.bid and the-saleroom run on Auction Technology Group’s platform and follow that platform’s fee structure, which may differ from LAX `
- L166 · case · `"Payment methods may include bank transfer, card payment, or other approved payment methods. LAX Bid may restrict payment methods depending on transaction value`
- L167 · case · `"Title will not pass to the buyer until LAX Bid has received full cleared funds for all sums due.",`
- L174 · case · `"If payment is not received by the due date, LAX Bid may, to the extent caused by breach, and without limiting any other rights or remedies:",`
- L189 · case · `"Please note that if LAX Bid is required to cancel the sale, then having fulfilled their obligation to sell the item, LAX Bid may still seek to recover the Buye`
- L203 · case · `"Where LAX Bid provides an express authenticity guarantee, the scope, duration, procedure, and exclusions of that guarantee will be stated separately.",`
- L204 · case · `"Unless expressly stated, LAX Bid does not provide an unlimited warranty of authenticity, attribution, value, future saleability, market performance, or investm`
- L212 · case · `"LAX Bid may assist with shipping, packaging, customs, or logistics as a convenience.",`
- L220 · case · `"Title to the lot passes only when LAX Bid has received full cleared funds for all sums due.",`
- L227 · case · `"If a lot is not collected within the stated collection period, LAX Bid may arrange storage at the buyer’s expense.",`
- L229 · case · `"LAX Bid is not responsible for loss, damage, deterioration, or delay arising from delayed collection except where caused by its proven negligence.",`
- L237 · case · `"Refunds or cancellations will only be considered where required by law, expressly agreed by LAX Bid in writing, or covered by a specific written guarantee.",`
- L252 · case · `"LAX Bid may correct errors in listings, bidding, pricing, estimates, invoices, descriptions, sale results, account information, or platform functionality.",`
- L253 · case · `"LAX Bid is not liable for missed bids, failed bids, connectivity issues, system outages, display errors, timing discrepancies, data delays, or third-party tech`
- L254 · case · `"Where a technical error materially affects an auction, LAX Bid may cancel, suspend, reopen, extend, amend, or otherwise adjust the auction process.",`
- L260 · case · `"LAX Bid may refuse service, cancel bids, suspend accounts, withdraw property, withhold settlement, or terminate participation where conduct appears fraudulent,`
- L266 · case · `"LAX Bid is not liable for delay or failure to perform caused by events outside its reasonable control, including technical outages, cyber incidents, transport `
- L272 · case · `"To the fullest extent permitted by law, LAX Bid is not liable for loss of profit, loss of opportunity, loss of expected value, market movement, indirect or con`
- L273 · case · `"LAX Bid’s total liability in connection with any lot shall not exceed the commission or buyer’s premium actually received by LAX Bid in respect of that lot, ex`
- L280 · case · `"Use of LAX Bid is subject to the platform’s Privacy Notice and Cookie Policy.",`
- L281 · case · `"LAX Bid may process personal data for account administration, compliance, payment processing, fraud prevention, marketing, logistics, transaction management, d`
- L287 · case · `"LAX Bid may amend these Conditions of Business from time to time.",`
- L301 · case · `"The courts of England and Wales shall have exclusive jurisdiction over any dispute arising from or connected with these Conditions, any auction, any consignmen`

**`apps/web/src/components/marketing/policy-routes.ts`**

- L20 · case · `{ href: "/buy", label: "Buy", sidebarLabel: "Buying at LAX Bid" },`
- L21 · case · `{ href: "/sell", label: "Sell", sidebarLabel: "Selling with LAX Bid" },`

**`apps/web/src/lib/legal-entity/client-acting-context.ts`**

- L59 · address · `* reaches sibling subdomains such as the ATG White Label on 'auctions.lax.bid'; every reader is`

**`apps/web/src/lib/legal-entity/org-module-enabled.ts`**

- L1 · identifier · `const PRODUCTION_HOSTS = new Set(["lax.bid", "www.lax.bid"]);`
- L1 · address · `const PRODUCTION_HOSTS = new Set(["lax.bid", "www.lax.bid"]);`

**`apps/web/src/lib/legal/conditions-of-business-part-c.ts`**

- L24 · case · `"All property submitted to LAX Bid is subject to review.",`
- L25 · case · `"LAX Bid may accept or decline any item at its discretion, including on the basis of market suitability, condition, provenance, authenticity, title, valuation, `
- L32 · case · `"By consigning property, the seller appoints LAX Bid as agent to inspect, catalogue, market, photograph, promote, offer, auction, sell, invoice, collect payment`
- L33 · case · `"Unless expressly agreed otherwise, LAX Bid acts as agent and does not take ownership of the property.",`
- L39 · case · `"LAX Bid requests of all sellers that they warrant the following – such warranties are however, not provided by LAX Bid and the buyer may only seek redress in r`
- L51 · case · `"the seller must immediately notify LAX Bid if any warranty becomes inaccurate or incomplete",`
- L57 · case · `"To the extent that a seller is in breach of these terms and the losses that occur as a result are reasonably foreseeable, the seller agrees to indemnify LAX Bi`
- L65 · case · `"Unless agreed otherwise, LAX Bid may determine catalogue estimates; estimates are not guarantees of sale price; LAX Bid may advise on reserve strategy; a lot w`
- L66 · case · `"LAX Bid may revise estimates, catalogue descriptions, lot placement, or sale strategy where it considers this appropriate.",`
- L74 · case · `"LAX Bid may deduct commission, expenses, taxes, and charges from sale proceeds before settlement to the seller.",`
- L80 · case · `"The seller authorises LAX Bid to photograph, film, describe, catalogue, promote, advertise, publish, and otherwise market the consigned lot.",`
- L81 · case · `"LAX Bid has discretion over catalogue placement, photography, description style, auction timing, marketing channels, lot grouping, editorial positioning, estim`
- L82 · case · `"LAX Bid may use images, descriptions, sale results, and related information for marketing, archival, editorial, platform, valuation-reference, and promotional `
- L88 · case · `"Unless otherwise agreed in writing, once a lot is consigned to LAX Bid, the seller must not sell, offer, advertise, pledge, withdraw, transfer, or otherwise di`
- L96 · case · `"A seller may not withdraw a lot once it has been catalogued, marketed, listed, promoted, or entered into an auction without LAX Bid’s written consent.",`
- L97 · case · `"If a seller withdraws a lot, LAX Bid may charge marketing costs, photography and cataloguing costs, transport and storage costs, insurance costs, administrativ`
- L105 · case · `"If a lot does not sell, LAX Bid may, with seller authorisation or under the relevant consignment agreement, re-offer the lot in a future auction, offer the lot`
- L112 · case · `"LAX Bid will settle sale proceeds to the seller only after the buyer has paid in full; funds have cleared; any compliance checks have been completed; the buyer`
- L114 · case · `"LAX Bid may withhold settlement where there is a title issue, authenticity concern, buyer dispute, chargeback risk, legal claim, regulatory concern, incomplete`
- L120 · case · `"If a buyer fails to pay, LAX Bid is not required to pay the seller.",`
- L121 · case · `"LAX Bid may, at its discretion, cancel the sale, pursue the buyer, re-offer the lot, arrange a private sale, return the lot to the seller, or take reasonable a`
- L122 · case · `"The seller acknowledges that LAX Bid’s obligation to remit proceeds depends on receipt of full cleared funds from the buyer.",`
- L129 · case · `"Where LAX Bid takes physical possession of a lot, LAX Bid will take reasonable care of the lot while in its custody.",`
- L130 · case · `"The seller is responsible for ensuring that adequate insurance is in place unless LAX Bid confirms in writing that insurance has been arranged.",`
- L131 · case · `"LAX Bid is not liable for loss or damage caused by existing defects, inherent vice, fragility, poor prior restoration, frames, glazing, mounts, or packaging, t`
- L137 · case · `"The seller must provide all documents reasonably requested by LAX Bid, including where applicable proof of identity, proof of address, proof of ownership, invo`
- L138 · case · `"LAX Bid may refuse to offer, list, market, sell, release, or settle a lot until satisfactory documentation has been provided.",`
- L145 · case · `"LAX Bid does not provide tax advice.",`

**`apps/worker/src/subject-export/summary.content.ts`**

- L50 · case · `"Your use of LAX Bid: bids, registrations and sign-ins.",`
- L73 · domain-name · `"Your use of LAX Shop and lax.art: orders, saved works and enquiries.",`
- L73 · case · `"Your use of LAX Shop and lax.art: orders, saved works and enquiries.",`
- L118 · case · `heading: "LAX Bid",`
- L125 · domain-name · `heading: "LAX Shop and lax.art",`
- L125 · case · `heading: "LAX Shop and lax.art",`

**`apps/worker/src/subject-export/summary.renderer.ts`**

- L200 · case · `<p class="brand">LAX Account</p>`

**`packages/identity-contracts/src/legal-documents.ts`**

- L22 · case · `account: "LAX Account",`
- L23 · case · `bid: "LAX Bid",`
- L24 · case · `shop: "LAX Shop",`
- L25 · domain-name · `art: "lax.art",`

**`packages/identity-contracts/src/subject-export.ts`**

- L281 · domain-name · `"The LAX products this browser was signed in to: LAX Account, LAX Bid, LAX Shop or lax.art.",`
- L281 · case · `"The LAX products this browser was signed in to: LAX Account, LAX Bid, LAX Shop or lax.art.",`
- L352 · related · `"When your account was created during a LAX Auctions sign-in, or null when we have no record.",`
- L356 · related · `"The first time you signed in to LAX Auctions with your LAX account, or null.",`
- L360 · related · `"The latest time you signed in to LAX Auctions with your LAX account, or null.",`
- L614 · domain-name · `f("kind", "An order placed online, or an original work sold to you on lax.art."),`
- L616 · domain-name · `f("site", "Whether the order came from LAX Shop or lax.art."),`
- L616 · case · `f("site", "Whether the order came from LAX Shop or lax.art."),`
- L671 · domain-name · `"Enquiries you made on LAX Shop and lax.art. Replies were sent by email and are not stored with the enquiry.",`
- L671 · case · `"Enquiries you made on LAX Shop and lax.art. Replies were sent by email and are not stored with the enquiry.",`
- L674 · domain-name · `f("site", "Whether the enquiry came from LAX Shop or lax.art."),`
- L674 · case · `f("site", "Whether the enquiry came from LAX Shop or lax.art."),`
- L711 · domain-name · `"Payouts for your sales on LAX Shop and lax.art, with the gross amount, fees and net amount of each sale. Present only if you sold.",`
- L711 · case · `"Payouts for your sales on LAX Shop and lax.art, with the gross amount, fees and net amount of each sale. Present only if you sold.",`
- L780 · case · `account: { name: "LAX Account", controllers: ["london-auction-xchange", "london-art-exchange"] },`
- L781 · case · `bid: { name: "LAX Bid", controllers: ["london-auction-xchange"] },`
- L782 · domain-name · `shop: { name: "LAX Shop and lax.art", controllers: ["london-art-exchange"] },`
- L782 · case · `shop: { name: "LAX Shop and lax.art", controllers: ["london-art-exchange"] },`

**`scripts/check-legal-names.mjs`**

- L129 · domain-name · `'Write the gallery as lax.art; use LAX_PRODUCT_NAMES:\n  ${product.join("\n  ")}',`

## A6. Staff tools (546 occurrences)


**`apps/shop-admin/src/app/(staff)/editorial/featured/page.tsx`**

- L51 · domain-name · `description="The cover image, prints, artists and categories the LAX Shop home features. The artists also lead on the lax.art home. Each part is saved on its ow`
- L51 · case · `description="The cover image, prints, artists and categories the LAX Shop home features. The artists also lead on the lax.art home. Each part is saved on its ow`

**`apps/shop-admin/src/app/(staff)/editorial/home/page.tsx`**

- L13 · domain-name · `export const metadata = { title: "lax.art home" };`
- L37 · domain-name · `return <AdminFailedPage title="lax.art home" status={status} />;`
- L46 · domain-name · `current="lax.art home"`
- L49 · domain-name · `title="lax.art home"`
- L51 · domain-name · `description="What lax.art features on its home and hub pages, slot by slot. Each slot is saved on its own and replaces everything in it; rows show in the order `

**`apps/shop-admin/src/app/(staff)/editorial/page.tsx`**

- L51 · domain-name · `label: "lax.art home",`
- L52 · domain-name · `description: "The hero, what is on and the stories the lax.art home features, slot by slot.",`
- L59 · domain-name · `"The prints, artists and categories the LAX Shop home features. The artists also lead on lax.art.",`
- L59 · case · `"The prints, artists and categories the LAX Shop home features. The artists also lead on lax.art.",`
- L66 · domain-name · `description="The content shown on lax.art. Everything starts as a draft and goes live when you publish it."`

**`apps/shop-admin/src/app/(staff)/overview/page.tsx`**

- L57 · domain-name · `description="What needs attention across lax.art and LAX Shop."`
- L57 · case · `description="What needs attention across lax.art and LAX Shop."`

**`apps/shop-admin/src/app/layout.tsx`**

- L9 · related · `title: { default: "LAX Admin", template: "%s · LAX Admin" },`
- L10 · domain-name · `description: "Staff administration for lax.art and LAX Shop",`
- L10 · case · `description: "Staff administration for lax.art and LAX Shop",`

**`apps/shop-admin/src/components/artist-applications/accept-artist-application-dialog.client.tsx`**

- L77 · case · `description="This makes them a gallery artist: it creates their artist profile, opens the artist portal to the LAX Account they applied with, and emails them a `
- L103 · domain-name · `description="Where the artist's page will live on lax.art. Lower-case words joined by hyphens."`
- L112 · address · `leading={<span className="text-staff-sm text-staff-muted">lax.art/artists/</span>}`

**`apps/shop-admin/src/components/artist-applications/artist-application-record.client.tsx`**

- L278 · case · `{ label: "Account", value: "LAX Account member" },`

**`apps/shop-admin/src/components/artist-applications/artist-applications-list.client.tsx`**

- L203 · domain-name · `description="Artists applying to join the gallery from lax.art. Pick one up, look at the work, and accept, decline or ask the artist for more."`
- L255 · domain-name · `description: "Applications artists send from lax.art arrive here.",`

**`apps/shop-admin/src/components/artists/artist-archive-dialog.client.tsx`**

- L19 · domain-name · `return "They return to the artist directories on LAX Shop and lax.art, and their artworks can be published again.";`
- L19 · case · `return "They return to the artist directories on LAX Shop and lax.art, and their artworks can be published again.";`
- L25 · domain-name · `return "They leave the artist directories on LAX Shop and lax.art. Their artworks, editions and sales stay on record, and you can restore them later. An artist `
- L25 · case · `return "They leave the artist directories on LAX Shop and lax.art. Their artworks, editions and sales stay on record, and you can restore them later. An artist `

**`apps/shop-admin/src/components/artists/artist-list.client.tsx`**

- L165 · domain-name · `description="Artists on lax.art and LAX Shop. Open one to link their sign-in, edit their search listing, see their works or archive them."`
- L165 · case · `description="Artists on lax.art and LAX Shop. Open one to link their sign-in, edit their search listing, see their works or archive them."`

**`apps/shop-admin/src/components/artists/artist-record-page.client.tsx`**

- L71 · case · `shop_order: "LAX Shop order",`
- L388 · case · `description="Link the account the artist signs in with, so they can manage their profile and sales in LAX Account."`
- L589 · case · `description="The account they sign in with stops managing this artist in LAX Account. Their profile, works and sales stay as they are, and you can link a sign-i`

**`apps/shop-admin/src/components/artwork-consignor/consignor-section.client.tsx`**

- L37 · related · `/** The anchor a "Set consignor" link elsewhere in LAX Admin opens the record at. */`

**`apps/shop-admin/src/components/artworks/artwork-editor.client.tsx`**

- L846 · domain-name · `description="Prints sell on LAX Shop; an original is shown on lax.art and sold by enquiry."`
- L846 · case · `description="Prints sell on LAX Shop; an original is shown on lax.art and sold by enquiry."`
- L865 · domain-name · `description="A unique work on lax.art, sold by enquiry. It has no edition price."`
- L878 · domain-name · `Find it in From Zoho and choose Offer on lax.art.`
- L900 · domain-name · `label="Original on lax.art"`
- L964 · domain-name · `description="Shown on lax.art. Kept in LAX; Zoho doesn't hold it."`
- L971 · domain-name · `placeholder="Write about the work for lax.art buyers: what it shows, how it was made, why it matters."`
- L1147 · domain-name · `label: "Original on lax.art",`
- L1154 · domain-name · `label="Original on lax.art"`
- L1574 · domain-name · `subtitle={'${record.title} · ${record.artist.displayName} · ${live ? "Live on lax.art" : "Draft on lax.art"}'}`

**`apps/shop-admin/src/components/artworks/artwork-list.client.tsx`**

- L344 · domain-name · `description="Every artwork on LAX Shop and lax.art, drafts and archived works included. Open one to edit its details, price, images and visibility."`
- L344 · case · `description="Every artwork on LAX Shop and lax.art, drafts and archived works included. Open one to edit its details, price, images and visibility."`

**`apps/shop-admin/src/components/artworks/edition-runs/edition-facts-fields.client.tsx`**

- L75 · case · `{ value: "digital", label: "Digital, in LAX Account" },`

**`apps/shop-admin/src/components/artworks/edition-runs/original-prints-fields.client.tsx`**

- L34 · case · `description="Shown on LAX Shop. It starts as the original's title."`

**`apps/shop-admin/src/components/artworks/import-artwork-form.client.tsx`**

- L132 · domain-name · `description="The artwork's address on lax.art."`
- L188 · domain-name · `<FieldSection title="Image" description="The primary image shown on lax.art.">`

**`apps/shop-admin/src/components/artworks/offer-at-auction-dialog.client.tsx`**

- L94 · domain-name · `'Move ${title} from lax.art to a LAX Bid sale. It starts as a draft lot with the same title, images and details.',`
- L94 · case · `'Move ${title} from lax.art to a LAX Bid sale. It starts as a draft lot with the same title, images and details.',`
- L96 · case · `'Offer ${title} in a LAX Bid sale. It starts as a draft lot with Zoho's title, images and details.',`
- L167 · case · `Open lot in LAX Bid`
- L219 · domain-name · `? "The artwork is off lax.art. Finish the lot in LAX Bid and publish it there to put it on sale."`
- L219 · case · `? "The artwork is off lax.art. Finish the lot in LAX Bid and publish it there to put it on sale."`
- L220 · case · `: "Finish the lot in LAX Bid and publish it there to put it on sale."}`
- L236 · case · `title="LAX Bid isn't connected to LAX Admin yet, so artworks can't be offered at auction from here."`
- L236 · related · `title="LAX Bid isn't connected to LAX Admin yet, so artworks can't be offered at auction from here."`
- L251 · case · `<Notice tone="info" title="No LAX Bid sale is open for new lots">`
- L252 · case · `Create a sale in LAX Bid first, then come back.`
- L271 · domain-name · `<Notice tone="info" title="This takes the artwork off lax.art">`
- L272 · domain-name · `The lax.art listing is withdrawn once the draft lot exists. Publishing the lot in LAX`
- L277 · domain-name · `<Notice tone="info" title="The lax.art draft stays a draft" />`
- L299 · case · `? 'In pounds. Zoho's price is ${zohoPrice.label}. Staff can change the starting price in LAX Bid before the lot is published.'`
- L300 · case · `: "In pounds. Staff can change it in LAX Bid before the lot is published."`
- L415 · case · `message: sales ? adminMutationErrorMessage(sales) : "Could not load LAX Bid sales.",`

**`apps/shop-admin/src/components/artworks/original-artwork-picker.client.tsx`**

- L34 · domain-name · `emptyText="No originals on lax.art match."`

**`apps/shop-admin/src/components/artworks/staff-catalogue-image-provider.client.tsx`**

- L15 · related · `* Seed images ship inside the storefronts, so LAX Admin loads each one from the storefront that`

**`apps/shop-admin/src/components/artworks/zoho-owned-details.tsx`**

- L54 · domain-name · `description="What the work is comes from Zoho. Write about it for lax.art buyers below."`

**`apps/shop-admin/src/components/artworks/zoho-where-it-is-panel.tsx`**

- L11 · domain-name · `const LIVE_CHIP = { label: "On lax.art", tone: "success", marker: "filled" } as const;`
- L12 · domain-name · `const DRAFT_CHIP = { label: "Draft on lax.art", tone: "info", marker: "hollow" } as const;`
- L29 · domain-name · `lead={live ? "Live on lax.art" : "Draft on lax.art"}`
- L85 · case · `Open lot in LAX Bid`

**`apps/shop-admin/src/components/audit/audit-log-list.client.tsx`**

- L60 · related · `* The LAX Admin audit log on the staff list template: who did what to which record and when,`
- L237 · related · `description="Who did what in LAX Admin, and when. Open an event to see exactly what changed."`

**`apps/shop-admin/src/components/clients/client-record-page.client.tsx`**

- L436 · case · `description: "Requests they send from LAX Account to sell more editions appear here.",`
- L451 · domain-name · `description: "Enquiries they send from the Shop or lax.art appear here.",`

**`apps/shop-admin/src/components/clients/clients-list.client.tsx`**

- L130 · domain-name · `? "The collectors and galleries assigned to you, with their Shop and lax.art activity."`

**`apps/shop-admin/src/components/editorial/editorial-editor.client.tsx`**

- L91 · address · `/** Where the item lives on lax.art ("lax.art/exhibitions/summer-show"), when it has an address. */`
- L349 · domain-name · `? 'Published “${name}” on lax.art'`
- L350 · domain-name · `: 'Unpublished “${name}”. It no longer shows on lax.art',`

**`apps/shop-admin/src/components/editorial/editorial-field-parts.client.tsx`**

- L241 · domain-name · `description="The address on lax.art: lowercase letters, numbers and single hyphens, such as summer-show-2026."`

**`apps/shop-admin/src/components/editorial/editorial-list.client.tsx`**

- L189 · domain-name · `toast.error("The lax.art address is not set up here, so a preview link cannot be opened.");`
- L211 · domain-name · `label: "Preview on lax.art",`

**`apps/shop-admin/src/components/editorial/editorial-preview-panel.client.tsx`**

- L52 · domain-name · `The lax.art address is not set up here, so only the token is available. Open{" "}`
- L53 · domain-name · `<code>/preview/&lt;token&gt;</code> on lax.art.`

**`apps/shop-admin/src/components/editorial/exhibition-fields.client.tsx`**

- L50 · domain-name · `<FieldSection title="Details" description="What it is and how it reads on lax.art.">`
- L100 · domain-name · `label="Featured on lax.art"`

**`apps/shop-admin/src/components/editorial/opening-hours-editor.client.tsx`**

- L168 · domain-name · `? "No opening hours are shown on lax.art."`
- L169 · domain-name · `: 'Shown on lax.art as: ${rows.map((row) => '${row.label} ${row.hours}').join("; ")}'}`

**`apps/shop-admin/src/components/editorial/page-fields.client.tsx`**

- L15 · domain-name · `<FieldSection title="Details" description="The page's title and its address on lax.art.">`

**`apps/shop-admin/src/components/editorial/story-fields.client.tsx`**

- L141 · domain-name · `<FieldSection title="Details" description="What it is and how it reads on lax.art.">`
- L206 · domain-name · `label="Featured on lax.art"`

**`apps/shop-admin/src/components/editorial/venue-fields.client.tsx`**

- L19 · domain-name · `<FieldSection title="Details" description="The venue's name, address on lax.art and picture.">`
- L156 · domain-name · `description="Days with the same hours are shown as one line on lax.art."`

**`apps/shop-admin/src/components/enquiries/enquiries-list.client.tsx`**

- L199 · domain-name · `description="Messages from lax.art and questions about artworks. Pick one up, keep notes, and close it when it is dealt with."`
- L276 · domain-name · `description: "New messages from lax.art and artwork pages appear here.",`
- L283 · domain-name · `"Messages from the lax.art contact forms and artwork enquiries appear here.",`

**`apps/shop-admin/src/components/enquiries/enquiry-conversation.client.tsx`**

- L260 · case · `value: detail.sender.type === "member" ? "LAX Account member" : "Guest",`
- L290 · domain-name · `View on lax.art`

**`apps/shop-admin/src/components/framing/framing-catalogue.client.tsx`**

- L218 · case · `description="The framing options LAX Shop offers. Each edition chooses which of these to offer. Prices include VAT."`
- L264 · case · `description="Add the framing LAX Shop offers: frame, mount, glazing, a price for each size and a lead time. Editions then choose which to offer."`

**`apps/shop-admin/src/components/from-zoho/bulk-link-dialog.client.tsx`**

- L87 · domain-name · `: 'Link ${plural(count, "lax.art listing", "lax.art listings")} to Zoho?'`
- L148 · domain-name · `title={'Zoho's details replace lax.art's on ${plural(summary.changed.length, "listing", "listings")}'}`
- L156 · domain-name · `<SummaryRow icon={<Pencil />} title="lax.art and Zoho already agree">`
- L163 · domain-name · `title={'${plural(summary.live, "live listing becomes", "live listings become")} On lax.art in the register'}`

**`apps/shop-admin/src/components/from-zoho/catalogue-changes.client.tsx`**

- L16 · domain-name · `lax_art: { name: "lax.art listing", now: "lax.art now" },`
- L26 · related · `/** LAX Admin's catalogue change in the kit's terms. */`
- L42 · related · `* LAX Admin's API. Renders nothing when they all match.`

**`apps/shop-admin/src/components/from-zoho/conflict-card.client.tsx`**

- L23 · related · `* confirms the choice and settles it through LAX Admin's API.`

**`apps/shop-admin/src/components/from-zoho/from-zoho-record.client.tsx`**

- L127 · domain-name · `Offer on lax.art…`
- L135 · domain-name · `Offer on lax.art…`
- L141 · domain-name · `<Link href={availability.href}>Open on lax.art</Link>`
- L149 · case · `Open lot in LAX Bid`
- L235 · domain-name · `<Notice tone="warning" title="This artwork can't go on lax.art yet">`

**`apps/shop-admin/src/components/from-zoho/link-changes.tsx`**

- L5 · domain-name · `export const BEFORE_HEADING = "lax.art now";`

**`apps/shop-admin/src/components/from-zoho/link-fixtures.ts`**

- L110 · domain-name · `title: 'lax.art work ${n}',`
- L132 · domain-name · `title: 'lax.art work ${n}',`

**`apps/shop-admin/src/components/from-zoho/link-lax-art-report.client.tsx`**

- L96 · domain-name · `title: "Every lax.art original is linked to Zoho",`
- L98 · domain-name · `"The one-place lock and moves now cover every original on lax.art. This tab is hidden until a new original needs linking.",`
- L223 · domain-name · `label="Link lax.art"`
- L227 · domain-name · `Where lax.art and Zoho disagree, Zoho's value replaces lax.art's; web addresses never`
- L320 · domain-name · `label: "On lax.art",`
- L343 · domain-name · `label: query.on === "live" ? "Live on lax.art" : "Draft on lax.art",`
- L576 · domain-name · `return '${listing.title} · ${listing.artistName} · ${listing.published ? "Live on lax.art" : "Draft on lax.art"}';`

**`apps/shop-admin/src/components/from-zoho/link-report-columns.client.tsx`**

- L31 · domain-name · `secondary={'${listing.artistName} · ${listing.published ? "Live on lax.art" : "Draft on lax.art"}'}`
- L40 · domain-name · `header: "lax.art listing",`

**`apps/shop-admin/src/components/from-zoho/offer-on-lax-art-dialog.client.tsx`**

- L155 · domain-name · `description: 'Shows "Enquire" on lax.art. Staff agree the price with the buyer.',`
- L199 · domain-name · `Open on lax.art`
- L214 · domain-name · `{formError ? "Try again" : "Create lax.art draft"}`
- L225 · domain-name · `title="Offer on lax.art"`
- L226 · domain-name · `description={'Creates a lax.art draft from Zoho's details. Nothing is public until you publish it.'}`
- L243 · domain-name · `<Notice tone="warning" title="This artwork can't go on lax.art yet">`
- L252 · domain-name · `<Notice tone="info" title="This artwork already has a lax.art draft">`
- L253 · domain-name · `{title} was put on lax.art a moment ago. Open it to write the description and publish.`
- L274 · domain-name · `label="lax.art artist"`
- L280 · domain-name · `: 'No lax.art artist has Zoho artist code ${ready.artistCode}. Choose one, and ${ready.artistCode} is saved on that artist for next time.'`
- L286 · domain-name · `placeholder="Choose a lax.art artist"`
- L330 · address · `leading={<span className="text-staff-muted">lax.art/artworks/</span>}`
- L453 · domain-name · `toast.success("lax.art draft created");`

**`apps/shop-admin/src/components/from-zoho/reopen-gallery-sale.client.tsx`**

- L84 · domain-name · `takes it off sale. No lax.art payment for it can complete while it is recorded as sold`

**`apps/shop-admin/src/components/from-zoho/use-register-row-actions.client.tsx`**

- L56 · domain-name · `label: "Offer on lax.art…",`

**`apps/shop-admin/src/components/help/help-article-editor.client.tsx`**

- L284 · domain-name · `publish ? 'Published “${record.question}” on lax.art' : 'Unpublished “${record.question}”',`
- L443 · domain-name · `Anyone with the link can see this draft on lax.art until{" "}`
- L526 · domain-name · `description="The answer shown on lax.art, built from blocks."`
- L610 · domain-name · `? "The question stops showing in the Help centre on lax.art. You can publish it again later."`
- L611 · domain-name · `: "The question and its answer appear in the Help centre on lax.art straight away, while its category is published."`

**`apps/shop-admin/src/components/help/help-articles-list.client.tsx`**

- L221 · domain-name · `description="Questions and answers shown on lax.art, in the order readers see them."`

**`apps/shop-admin/src/components/help/help-categories-list.client.tsx`**

- L197 · domain-name · `description="Questions are grouped by category on lax.art, in this order. Only published categories appear."`

**`apps/shop-admin/src/components/help/help-category-dialog.client.tsx`**

- L125 · domain-name · `? "Changing the slug changes the address of its filtered list on lax.art."`

**`apps/shop-admin/src/components/help/help-confirm-dialogs.client.tsx`**

- L26 · domain-name · `? "The question and its answer appear in the Help centre on lax.art straight away, while its category is published."`
- L27 · domain-name · `: "The question stops showing in the Help centre on lax.art. You can publish it again later.";`
- L30 · domain-name · `? "The category and its published questions appear in the Help centre on lax.art straight away."`
- L31 · domain-name · `: "The category and all of its questions stop showing in the Help centre on lax.art. You can publish it again later.";`
- L71 · domain-name · `publish ? 'Published “${subject.title}” on lax.art' : 'Unpublished “${subject.title}”',`
- L106 · domain-name · `? "The question and its answer are removed from lax.art and cannot be restored. Unpublish it instead if you may want it back."`
- L107 · domain-name · `: "The category is removed and cannot be restored. It has no questions, so nothing else changes on lax.art."`

**`apps/shop-admin/src/components/lax-staff-access-provider.client.tsx`**

- L8 · related · `* Gives every kit action in LAX Admin the signed-in person's capabilities, so an action they may`

**`apps/shop-admin/src/components/merchandise/merchandise-list.client.tsx`**

- L49 · case · `? "The product is removed from LAX Shop straight away: it leaves the catalogue, its page is not found and shoppers holding it in a basket can no longer check ou`
- L50 · case · `: "The product returns to LAX Shop straight away, with its variants that are on sale, and can be bought again."`
- L184 · case · `description="Merchandise sold on LAX Shop, with its variants, prices and stock."`
- L213 · case · `? "Create a product to start selling merchandise on LAX Shop."`

**`apps/shop-admin/src/components/orders/gallery-sale-dialogs.client.tsx`**

- L167 · related · `description="The print goes back on sale online and in the gallery. Any deposit taken is refunded outside LAX Admin."`

**`apps/shop-admin/src/components/orders/order-list.client.tsx`**

- L375 · domain-name · `description="Every Shop, lax.art and gallery order, newest first. Open one to refund, update fulfilment or send it to production."`

**`apps/shop-admin/src/components/requests/sale-request-dialogs.client.tsx`**

- L132 · case · `description: '${request.ownerDisplayName} sees this in LAX Account. Say what would change the answer.',`

**`apps/shop-admin/src/components/requests/sale-requests-list.client.tsx`**

- L134 · case · `description="Owners asking to sell more editions than they are authorised for. Approve or decline each request; the owner sees the answer in LAX Account."`
- L158 · case · `"Owners ask for a higher sale limit from LAX Account. New requests appear here for review.",`

**`apps/shop-admin/src/components/root-error/root-error-panel.client.tsx`**

- L17 · related · `title: "LAX Admin could not load",`

**`apps/shop-admin/src/components/sales/record-third-party-sale-dialog.client.tsx`**

- L455 · case · `? "A print sold in the gallery. It becomes a LAX Shop order with its invoice and VAT, as online."`

**`apps/shop-admin/src/components/sales/third-party-sales-list.client.tsx`**

- L62 · related · `description="The fee is approved for this sale. An approved fee cannot be changed or withdrawn from LAX Admin."`

**`apps/shop-admin/src/components/shop-admin-shell.client.tsx`**

- L103 · related · `* Binds the staff shell to LAX Admin: the Next router, the session's nav, the theme cookie and`

**`apps/shop-admin/src/components/staff/staff-list.client.tsx`**

- L61 · related · `description: "People given a LAX Admin role in Bid admin appear here.",`
- L65 · related · `description: "Staff who can sign in to LAX Admin appear here.",`
- L69 · related · `description: "When someone's last LAX Admin role ends they appear here.",`
- L73 · related · `/** Managing staff needs the LAX Admin settings capability, which only Administrators hold. */`
- L113 · related · `* Who can sign in to LAX Admin, on the staff list template: views by access with counts, search`
- L220 · related · `description="Everyone who can sign in to LAX Admin, their roles and when they were last active. Roles are managed in Bid admin."`

**`apps/shop-admin/src/lib/delivery-quotes.ts`**

- L15 · related · `* LAX Admin › Orders › Delivery quotes, in words. The rules are the domain's, run as staff type and`

**`apps/shop-admin/src/lib/delivery-regions.ts`**

- L17 · related · `* LAX Admin › Settings › Delivery regions, in words. The rules are the domain's, run as staff type`
- L21 · address · `/** Who is in each region, said the way lax.bid/shipping says it. */`

**`apps/shop-admin/src/lib/edition-run-form.ts`**

- L277 · domain-name · `"Buyer prints need an original on lax.art. Link the original or set buyers to 0";`

**`apps/shop-admin/src/lib/editorial-entities.ts`**

- L18 · domain-name · `description: "Exhibitions, films and events shown on lax.art.",`
- L29 · domain-name · `description: "Articles, films, podcast episodes, press and guides for lax.art.",`
- L51 · domain-name · `description: "Fixed pages such as how to buy, each with its own address on lax.art.",`

**`apps/shop-admin/src/lib/home-cover.ts`**

- L28 · case · `"The picture that leads the LAX Shop home. Without one, the home leads with the newest release. Saved changes go live at once.",`

**`apps/shop-admin/src/lib/home-features.ts`**

- L22 · related · `* Featured on home in LAX Admin: what each list is called, what it drives, and each row's`
- L55 · case · `description: 'The LAX Shop home leads with the first of these on sale with an image, from the first ${HOME_RELEASE_CANDIDATE_LIMIT}.',`
- L64 · domain-name · `"Shown first in the artists on the LAX Shop and lax.art homes, in this order. Each home leaves out an artist it has nothing of.",`
- L64 · case · `"Shown first in the artists on the LAX Shop and lax.art homes, in this order. Each home leaves out an artist it has nothing of.",`
- L72 · case · `description: "The order of the categories in Browse by on the LAX Shop home.",`
- L93 · domain-name · `on_art: { tone: "info", label: "On lax.art" },`
- L94 · case · `on_shop: { tone: "success", label: "On LAX Shop" },`

**`apps/shop-admin/src/lib/offer-at-auction-links.ts`**

- L3 · related · `/** The addresses a LAX Admin screen can open. A missing one means the person cannot open it. */`

**`apps/shop-admin/src/lib/offer-on-lax-art-form.ts`**

- L62 · domain-name · `if (!form.artistId) errors.artistId = 'Choose the lax.art artist for ${zohoArtistName}.';`

**`apps/shop-admin/src/lib/saved-views-port.client.ts`**

- L55 · related · `/** One list's saved views, stored through LAX Admin's staff proxy to shop-api. */`

**`apps/shop-admin/src/server/application/admin-code-registry-actions.server.ts`**

- L8 · related · `* LAX Admin's calls for the code registries (design zoho-catalogue-master 10.2): an Administrator`

**`apps/shop-admin/src/server/application/admin-consignor-agreement-actions.server.ts`**

- L14 · related · `* LAX Admin's calls for a consignor's agreements on their client page. Adding, replacing and`

**`apps/shop-admin/src/server/application/admin-inventory-actions.server.ts`**

- L54 · case · `return read("inventory/auction-sales", "Could not load LAX Bid sales. Try again.");`

**`apps/shop-admin/src/server/application/admin-stock-location-actions.server.ts`**

- L12 · related · `* LAX Admin's calls for stock location: keep the list of locations (Administrators, with a recent`

**`apps/shop-admin/src/server/application/delivery-quote-actions.server.ts`**

- L7 · related · `* LAX Admin's calls for Delivery quotes: send a price and carrier, or say the gallery cannot`

**`apps/shop-admin/src/server/application/delivery-regions-actions.server.ts`**

- L9 · related · `* LAX Admin's calls for Delivery regions: save one region, and save the countries not delivered`

**`apps/shop-admin/src/server/application/edition-run-actions.server.ts`**

- L21 · related · `* LAX Admin's calls for runs of prints: change a draft's run, save, confirm or correct its`

**`apps/shop-admin/src/server/application/framing-actions.server.ts`**

- L13 · related · `* LAX Admin's calls for the framing catalogue: add an option, save one, offer or pause one.`

**`apps/shop-admin/src/server/application/home-cover-actions.server.ts`**

- L14 · related · `* LAX Admin's calls for the Shop home's cover image: search the Shop's pictures, save the choice`

**`apps/shop-admin/src/server/application/home-features-actions.server.ts`**

- L15 · related · `* LAX Admin's calls for Featured on home: search what can be added to a list, and save a list.`

**`apps/shop-admin/src/server/application/load-staff-products.ts`**

- L43 · related · `* The staff tools offered in LAX Admin's product switcher: LAX Admin itself, plus Bid admin when`
- L44 · related · `* the Bid API says this person can open it. Without an answer, only LAX Admin is listed (the`

**`apps/shop-admin/src/server/application/load-zoho-failed-jobs-href.ts`**

- L6 · related · `* Where "Open in Failed jobs" goes from a LAX Admin record that is not in Zoho, or null when the`

**`apps/shop-admin/src/server/application/print-fulfilment-actions.server.ts`**

- L14 · related · `* LAX Admin's calls for packing: confirm the print in hand against an order line, send another`

**`apps/shop-admin/src/server/application/refresh-staff-session.ts`**

- L9 · related · `* LAX Admin signs in against the same Identity issuer as LAX Bid and LAX Account, which may leave`

**`apps/shop-admin/src/server/config.ts`**

- L24 · related · `* Bid API's internal address, where LAX Admin asks which staff tools the signed-in person can`
- L25 · related · `* open. Unset leaves the product switcher on LAX Admin alone.`
- L40 · address · `(source.NODE_ENV === "production" ? "https://admin.shop.lax.art" : "http://localhost:3030")`

**`apps/shop-admin/src/server/domain/admin-nav.vm.ts`**

- L154 · domain-name · `label: "lax.art home",`

**`apps/shop-admin/src/server/domain/artwork-list.vm.ts`**

- L76 · case · `shop: "LAX Shop",`
- L77 · domain-name · `art: "lax.art",`
- L263 · domain-name · `return channels.length === 1 && only ? CHANNEL_LABELS[only] : "LAX Shop and lax.art";`
- L263 · case · `return channels.length === 1 && only ? CHANNEL_LABELS[only] : "LAX Shop and lax.art";`

**`apps/shop-admin/src/server/domain/audit-log.vm.ts`**

- L6 · related · `* How an audit event reads in LAX Admin: what happened in words, who did it (a person by name,`
- L155 · related · `/** The record's page or list panel in LAX Admin, when it has one. */`

**`apps/shop-admin/src/server/domain/client-record.vm.ts`**

- L5 · related · `* A client's record page in LAX Admin: their Shop and lax.art activity only. Their bidding lives`

**`apps/shop-admin/src/server/domain/consignor-agreement.vm.ts`**

- L17 · case · `lax_bid: "LAX Bid",`
- L18 · domain-name · `lax_art: "lax.art",`

**`apps/shop-admin/src/server/domain/edition-run.vm.ts`**

- L23 · related · `* How a run reads for staff in LAX Admin: its short list label, its one-line summary, the open`

**`apps/shop-admin/src/server/domain/editorial-links.vm.ts`**

- L67 · domain-name · `description: "Stories that appear alongside this exhibition. lax.art orders them by date.",`
- L100 · domain-name · `description: "Exhibitions this story relates to. lax.art orders them by date.",`
- L215 · domain-name · `? 'Only the first ${PUBLIC_RAIL_LIMIT} appear on lax.art.'`
- L216 · domain-name · `: 'Only ${PUBLIC_RAIL_LIMIT} of these appear on lax.art.';`

**`apps/shop-admin/src/server/domain/editorial-publication.vm.ts`**

- L10 · domain-name · `return host || "lax.art";`
- L13 · address · `/** "lax.art/exhibitions/summer-show", or null for an item with no fixed address (pages). */`
- L49 · domain-name · `? '${where} goes live on lax.art straight away. You can unpublish it later.'`
- L50 · domain-name · `: 'The ${noun} goes live on lax.art straight away. You can unpublish it later.',`
- L55 · domain-name · `description: '${where} stops showing on lax.art. You can publish it again later.',`

**`apps/shop-admin/src/server/domain/enum-labels.copy.ts`**

- L4 · related · `* Staff words for machine values that reach LAX Admin screens. Each map covers every value of its`

**`apps/shop-admin/src/server/domain/gallery-sale.vm.ts`**

- L23 · related · `* the form rules of a gallery print sale in LAX Admin. The payment rules are shop-domain's, the`
- L53 · case · `shop: "LAX Shop",`
- L54 · domain-name · `art: "lax.art",`
- L100 · related · `* shop-domain's 'checkGalleryPayment', the one shop-api applies; only the words are LAX Admin's.`
- L125 · case · `const base = "In pounds, VAT included, as on LAX Shop.";`

**`apps/shop-admin/src/server/domain/lax-staff-access.ts`**

- L7 · related · `* The signed-in person's LAX Admin permissions for the staff kit: the capabilities the session`
- L8 · related · `* says their roles give together, which are what shop-api checks. A permission LAX Admin does`

**`apps/shop-admin/src/server/domain/order-list.vm.ts`**

- L338 · case · `return order.buyerIsGuest ? "Guest checkout, no LAX account" : "LAX Account";`

**`apps/shop-admin/src/server/domain/people-lists.vm.ts`**

- L10 · related · `* The people lists in LAX Admin: clients, staff and the audit log. Each one's views, filters,`

**`apps/shop-admin/src/server/domain/release-alert-sends.copy.ts`**

- L4 · related · `* Every word of the release-alert send log in LAX Admin (docs/design/staff-gaps-delivery-zoho-`

**`apps/shop-admin/src/server/domain/sales-lists.vm.ts`**

- L19 · related · `* The sales and operations lists in LAX Admin: each one's views, filters, sorts and the param`

**`apps/shop-admin/src/server/domain/staff-directory.vm.ts`**

- L8 · related · `/** Every LAX Admin role, in the order the role filter lists them. */`
- L13 · related · `/** What each role lets someone see and do in LAX Admin, in plain words. */`

**`apps/shop-admin/src/server/domain/staff-role-label.vm.ts`**

- L3 · related · `/** LAX Admin's role names as staff read them; the same names Bid admin uses for these roles. */`

**`apps/shop-admin/src/server/domain/staff-status.ts`**

- L5 · related · `* Every LAX Admin status on the kit's five tones, in one table, so a payout, a hold or a`

**`apps/shop-admin/src/server/domain/stock-location.vm.ts`**

- L10 · related · `* Stock location in LAX Admin (docs/design/stock-location.md): the list of places an original can`

**`apps/shop-admin/src/server/domain/where-it-is.vm.ts`**

- L7 · related · `* '@auction/artwork-register-contracts'; this turns one into the text LAX Admin shows. Pure, so`
- L45 · case · `trail: " on LAX Shop",`
- L46 · domain-name · `note: "They are not offered on lax.art or at auction.",`
- L54 · domain-name · `note: "It can go on lax.art or into a LAX Bid sale. Only one place at a time.",`
- L54 · case · `note: "It can go on lax.art or into a LAX Bid sale. Only one place at a time.",`
- L59 · domain-name · `lead: "Draft on lax.art",`
- L66 · domain-name · `lead: "Live on lax.art",`
- L72 · case · `lead: "Draft lot in LAX Bid",`
- L78 · case · `lead: "In a LAX Bid sale",`
- L80 · case · `note: "Withdraw the lot in LAX Bid to offer it anywhere else.",`

**`apps/shop-admin/src/server/domain/zoho-catalogue-check.vm.ts`**

- L58 · case · `lax_shop_refused: "LAX Shop's rules refused the change",`
- L146 · case · `detail: 'LAX Shop refused ${records} because it still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax) while the sync from Zoho is live. Set PRINT_CATAL`

**`apps/shop-admin/src/server/domain/zoho-link-list.vm.ts`**

- L45 · domain-name · `{ value: "live", label: "Live on lax.art" },`

**`apps/shop-admin/src/server/domain/zoho-link.vm.ts`**

- L23 · domain-name · `stock_code_unknown: "The stock code on lax.art is not in Zoho",`
- L97 · domain-name · `? "lax.art and Zoho already agree."`
- L102 · domain-name · `? "It becomes On lax.art in the register."`
- L103 · domain-name · `: "It is live on lax.art."`
- L105 · domain-name · `? "It stays a draft. The register shows it as On lax.art when it is published."`

**`apps/shop-admin/src/server/domain/zoho-register.vm.ts`**

- L54 · domain-name · `link: "Link lax.art",`
- L267 · domain-name · `lax_art: { label: "On lax.art", tone: "success" },`
- L268 · case · `bid_sale: { label: "In a LAX Bid sale", tone: "info" },`
- L471 · domain-name · `lax_art_unavailable: "lax.art could not be reached",`
- L472 · domain-name · `lax_art_refused: "lax.art refused the request",`
- L484 · case · `return '${updates} stopped after ${count === 1 ? "its" : "their"} retries. ${they} waiting in Failed jobs in LAX Bid admin.';`
- L572 · domain-name · `return { title: "lax.art draft created", tone: "success" };`
- L575 · domain-name · `title: "Linked to a lax.art artwork",`
- L576 · address · `...(typeof payload.slug === "string" ? { detail: 'lax.art/${payload.slug}' } : {}),`
- L581 · domain-name · `title: "Link to the lax.art artwork removed",`
- L590 · case · `? // Recorded when the sale is; LAX Shop unpublishes the listing on its next run.`
- L591 · domain-name · `"Zoho's Status became Sold. lax.art listing to be taken off sale."`
- L622 · domain-name · `title: "Returned to lax.art as a draft",`
- L623 · case · `detail: "From a LAX Bid lot",`
- L630 · domain-name · `payload.withdrawnFromLaxArt === true ? "Taken off lax.art" : null,`
- L769 · case · `reason: "A draft lot is already in LAX Bid. Open it there to finish and publish it.",`

**`apps/shop-admin/src/server/domain/zoho-sync-health.vm.ts`**

- L139 · case · `: "Waiting in Failed jobs in LAX Bid admin"`

**`apps/shop-admin/src/server/infrastructure/http-staff-tools-access.ts`**

- L9 · related · `/** The only scope LAX Admin asks Bid for: it opens the staff tools route and nothing else. */`
- L50 · related · `* throwing, so a Bid outage can never break a LAX Admin page.`

**`apps/shop-api/src/application/admin/lax-admin-role-migration-report.ts`**

- L8 · related · `/** A pending invitation that gives LAX Admin roles once it is accepted. */`
- L51 · related · `"# LAX Admin roles: dry run",`
- L57 · related · `'- Active LAX Admin staff: ${plan.changes.length}',`
- L61 · related · `'- Pending invitations with LAX Admin roles: ${input.invitations.length}',`
- L69 · related · `lines.push("No active LAX Admin staff.", "");`
- L90 · related · `lines.push("| Invited | LAX Admin roles on acceptance |", "| --- | --- |");`

**`apps/shop-api/src/application/admin/original-move.service.ts`**

- L321 · domain-name · `'The draft lot is ready in ${sale.title}, but the artwork could not be taken off lax.art. Try again: the same lot is reused.',`
- L368 · case · `"LAX Bid could not be reached. Try again in a moment.",`

**`apps/shop-api/src/application/admin/reopen-art-listing.service.ts`**

- L16 · related · `* goes live here; staff publish it from LAX Admin, which is what records it as offered on lax.art.`
- L39 · domain-name · `"There is no lax.art record for this artwork yet. Create it from the Zoho record in LAX Admin first.",`
- L39 · related · `"There is no lax.art record for this artwork yet. Create it from the Zoho record in LAX Admin first.",`

**`apps/shop-api/src/application/admin/shop-staff-roster.service.ts`**

- L15 · related · `/** A requested LAX Admin role change broke a roster rule; nothing was written. */`
- L64 · related · `* Gives, removes and records the end of LAX Admin roles. Every change is checked with the role`
- L65 · related · `* rules Bid admin uses (one engine, LAX Admin's table), written with its audit entry, and keeps`

**`apps/shop-api/src/application/artwork-register/artwork-register-review.service.ts`**

- L204 · related · `* The From Zoho queue for LAX Admin: artworks that came in from Zoho and are not offered yet,`

**`apps/shop-api/src/application/artwork-register/catalogue-change.service.ts`**

- L95 · case · `if (!lot) throw new ShopDomainError("This artwork has no lot in LAX Bid.");`
- L99 · case · `"This lot is in a sale that is live or coming up, so it is not changed from Zoho. Edit the lot in LAX Bid if it should match.",`

**`apps/shop-api/src/application/artwork-register/catalogue-change.ts`**

- L18 · domain-name · `"This listing is live on lax.art, so it is not changed from Zoho automatically. Edit the listing if it should match.";`
- L20 · case · `"This lot is in a sale that is live or coming up, so it is not changed from Zoho. Edit the lot in LAX Bid if it should match.";`

**`apps/shop-api/src/application/artwork-register/code-registry.service.ts`**

- L156 · related · `* LAX's code registries in LAX Admin (design zoho-catalogue-master 10.2). Anyone who can open From`

**`apps/shop-api/src/application/artwork-register/consignor-agreement.service.ts`**

- L71 · domain-name · `unknown_place: "Choose from LAX Bid, lax.art and private sale.",`
- L71 · case · `unknown_place: "Choose from LAX Bid, lax.art and private sale.",`
- L144 · related · `* Consignor agreements on a client's page in LAX Admin (ZI-5, decision pack 17 November 2026,`

**`apps/shop-api/src/application/artwork-register/location-ref.presenter.ts`**

- L4 · related · `/** A location as LAX Admin shows it beside an artwork: its name, marked "(retired)" when so. */`

**`apps/shop-api/src/application/artwork-register/stock-location.service.ts`**

- L133 · related · `* The parsed values, or a 400 naming every field at fault ('issues'), so LAX Admin shows each`
- L187 · related · `* Stock location in LAX Admin. Every write runs in one unit of work with its idempotency record`

**`apps/shop-api/src/application/artwork-register/zoho-link-differences.ts`**

- L136 · domain-name · `artistRefusal = 'The lax.art artist for Zoho artist code ${entry.artist.code} (${artistForCode.displayName}) is archived. Restore the artist first.';`
- L141 · domain-name · `artistRefusal = 'No lax.art artist has Zoho artist code ${entry.artist.code} (${entry.artist.name}), and this artwork's artist is ${listing.artistName}. Add the`

**`apps/shop-api/src/application/artwork-register/zoho-link.service.ts`**

- L54 · domain-name · `lax_art: "On lax.art",`
- L55 · case · `bid_sale: "In a LAX Bid sale",`

**`apps/shop-api/src/application/artwork-register/zoho-sync-health.service.ts`**

- L80 · related · `* LAX Admin's Sync health tab: whether Zoho and LAX are keeping up with each other. Reads the`

**`apps/shop-api/src/application/edition-runs/edition-run-input.ts`**

- L84 · related · `// LAX Admin sent the artist's percent before open runs had a collector share.`
- L134 · related · `* A batch as staff asked for it: how many prints. LAX Admin from before the cumulative`

**`apps/shop-api/src/application/edition-runs/zoho-print-catalogue.service.ts`**

- L199 · domain-name · `"The original has no lax.art listing to make the prints from yet.",`
- L216 · case · `refused("main_listing_missing", "The main run has no listing in LAX Shop yet."),`
- L357 · case · `: refused("listing_missing", "LAX Shop has no listing for this run.");`

**`apps/shop-api/src/routes/admin/v1/admin-artist-applications.routes.ts`**

- L50 · related · `* The applications queue and its record in LAX Admin. Every route needs`

**`apps/shop-api/src/routes/admin/v1/admin-artwork-consignor.routes.ts`**

- L37 · related · `* The Consignor field on a From Zoho record in LAX Admin (ZI-5, decision pack 17 November 2026,`
- L47 · related · `*   and the LAX Admin audit row in the same transaction as the change.`

**`apps/shop-api/src/routes/admin/v1/admin-artwork-register.routes.ts`**

- L34 · related · `* The From Zoho queue in LAX Admin: artworks that came in from Zoho and are not offered yet,`

**`apps/shop-api/src/routes/admin/v1/admin-code-registry.routes.ts`**

- L33 · related · `* LAX's code registries in LAX Admin (design zoho-catalogue-master 10.2).`

**`apps/shop-api/src/routes/admin/v1/admin-consignor-agreement.routes.ts`**

- L56 · related · `* Consignor agreements on a client's page in LAX Admin (ZI-5, decision pack 17 November 2026,`
- L67 · related · `* Every write takes an 'Idempotency-Key' and writes its LAX Admin audit row in the same`

**`apps/shop-api/src/routes/admin/v1/admin-release-alerts.routes.ts`**

- L19 · related · `* The release alert list in LAX Admin: how many people are on it, and what each published release`

**`apps/shop-api/src/routes/admin/v1/admin-stock-location.routes.ts`**

- L56 · related · `* Stock location in LAX Admin (docs/design/stock-location.md).`
- L65 · related · `* Every write takes an 'Idempotency-Key', and writes its LAX Admin audit row in the same`

**`apps/shop-api/src/routes/admin/v1/delivery-quotes.routes.ts`**

- L63 · related · `* LAX Admin › Orders › Delivery quotes. Every staff member who can open orders reads the list;`

**`apps/shop-api/src/routes/admin/v1/delivery-regions.routes.ts`**

- L23 · related · `* Delivery regions in LAX Admin › Settings. Every staff member can read them (the delivery page`

**`apps/shop-api/src/routes/admin/v1/edition-framing.routes.ts`**

- L26 · related · `* Framing on an edition, in LAX Admin: how it is sold, which catalogue options it offers and its`

**`apps/shop-api/src/routes/admin/v1/edition-runs.routes.ts`**

- L79 · related · `* Runs of prints in LAX Admin: change a draft's run, record and confirm its edition facts,`

**`apps/shop-api/src/routes/admin/v1/framing.routes.ts`**

- L34 · related · `* The framing catalogue in LAX Admin: ready-made framing options, each priced per size band.`

**`apps/shop-api/src/routes/admin/v1/gallery-sales.routes.ts`**

- L29 · related · `* LAX Admin › Record a sale made outside the shop › Sold by LAX in the gallery (design 2.3). A`

**`apps/shop-api/src/routes/admin/v1/home-cover.routes.ts`**

- L24 · related · `* The picture that leads the Shop home's first screen, in LAX Admin. Every staff member can read`

**`apps/shop-api/src/routes/admin/v1/home-features.routes.ts`**

- L31 · related · `* Featured on home in LAX Admin: the prints, artists and categories the Shop home features (the`

**`apps/shop-api/src/routes/admin/v1/print-fulfilment.routes.ts`**

- L43 · related · `* Packing in LAX Admin: an order's pick list, confirming the print in hand, sending another print`

**`apps/web/src/app/admin/(platform)/enquiries/loading.tsx`**

- L7 · domain-name · `description="Every enquiry from lax.bid. Each gets a reply within two business days."`

**`apps/web/src/app/admin/(platform)/settings/home-page/page.tsx`**

- L12 · case · `"Choices for the LAX Bid home page that belong to no sale.",`
- L23 · case · `description="Choices for the LAX Bid home page that belong to no sale. Covers, featured lots and pins are set on each sale."`

**`apps/web/src/app/admin/(platform)/settings/security/page.tsx`**

- L19 · related · `<FormPage title="Security" description="How LAX staff sign in, across Bid admin and LAX Admin.">`

**`apps/web/src/app/admin/(platform)/settings/unlinked-originals/page.tsx`**

- L13 · case · `"Live originals with no Zoho record, and the switch that stops LAX Bid publishing more.",`
- L24 · case · `description="Originals that are live without a Zoho record, and the switch that stops LAX Bid publishing more."`

**`apps/web/src/components/admin/atg/atg-sale-link-section.tsx`**

- L26 · related · `const TITLE = "LAX Auctions sale link";`
- L28 · domain-name · `"The sale's page on LAX Auctions. The Bid and Register buttons on lax.bid open it, and the White Label home while it is empty.";`
- L28 · related · `"The sale's page on LAX Auctions. The Bid and Register buttons on lax.bid open it, and the White Label home while it is empty.";`
- L30 · address · `"Copy it from the address bar on the White Label, for example https://auctions.lax.bid/auctions/9846/laxc10004.";`
- L99 · related · `* Staff enter the sale's page on LAX Auctions, because ATG's API gives no address for it. It can`
- L100 · related · `* be set in every state a LAX Auctions sale has, since it matters most once the auction is live;`
- L139 · address · `placeholder="https://auctions.lax.bid/auctions/…"`

**`apps/web/src/components/admin/atg/atg-saleroom-link-section.tsx`**

- L26 · related · `"The sale's page on the-saleroom. Visitors see it as “Also on the-saleroom” under the LAX Auctions button on the sale and its lots. ATG does not send it, so add`

**`apps/web/src/components/admin/atg/atg-tab-settings-sections.tsx`**

- L24 · related · `/** The sections of the ATG tab that configure the sale: ATG settings, the LAX Auctions sale link and the-saleroom link. */`

**`apps/web/src/components/admin/audit/audit-log-list.tsx`**

- L106 · case · `...(action.value.startsWith("shop.") ? { description: "LAX Shop" } : {}),`

**`apps/web/src/components/admin/category-form/category-form.tsx`**

- L200 · case · `description="Shown at the top of the category page and as this department's picture on the LAX Bid home page. Without one, the home page uses the latest sold lo`

**`apps/web/src/components/admin/data-requests/continue-data-request-dialog.tsx`**

- L132 · case · `It shows as continued manually. The person's LAX Account page keeps saying it's taking`

**`apps/web/src/components/admin/enquiries/enquiries-list.tsx`**

- L218 · domain-name · `description="Every enquiry from lax.bid. Each gets a reply within two business days."`

**`apps/web/src/components/admin/event-rsvps/check-in-scan-tab.tsx`**

- L56 · address · `placeholder="https://event.lax.bid/pass/…"`

**`apps/web/src/components/admin/event-rsvps/onsite-event-form-model.ts`**

- L132 · address · `errors.micrositeUrl = "Enter a full web address, for example https://event.lax.bid/lax002";`

**`apps/web/src/components/admin/event-rsvps/onsite-event-form.tsx`**

- L386 · address · `placeholder="e.g. events@lax.bid"`
- L399 · address · `placeholder="e.g. https://event.lax.bid/lax002"`

**`apps/web/src/components/admin/kit/sheet-sourced-field.tsx`**

- L12 · domain-name · `description="A read-only field for a value another system owns, such as a lax.art artwork's details that come from Zoho. The mark says where it comes from; the `

**`apps/web/src/components/admin/kit/sheet-where-it-is.tsx`**

- L16 · domain-name · `draftLaxArt: { label: "Draft on lax.art", tone: "info", marker: "hollow" },`
- L17 · domain-name · `laxArt: { label: "On lax.art", tone: "success", marker: "filled" },`
- L18 · case · `draftLot: { label: "Draft lot in LAX Bid", tone: "info", marker: "hollow" },`
- L19 · case · `bidSale: { label: "In a LAX Bid sale", tone: "info", marker: "filled" },`
- L28 · domain-name · `title: "Published on lax.art",`
- L29 · domain-name · `detail: "Not offered → On lax.art",`
- L46 · domain-name · `Offer on lax.art…`
- L59 · domain-name · `Open on lax.art`
- L63 · domain-name · `View on lax.art`
- L71 · case · `Open lot in LAX Bid`
- L81 · domain-name · `description="One block for the From Zoho record, the lax.art artwork page and the Bid lot page. A hollow marker means buyers can't see it yet, a filled one that`
- L94 · domain-name · `note="It can go on lax.art or into a LAX Bid sale. Only one place at a time."`
- L94 · case · `note="It can go on lax.art or into a LAX Bid sale. Only one place at a time."`
- L103 · domain-name · `lead="Draft on lax.art"`
- L110 · domain-name · `lead="Live on lax.art"`
- L118 · case · `lead="Draft lot in LAX Bid"`
- L120 · domain-name · `note="The lax.art draft stays a draft."`
- L125 · case · `lead="In a LAX Bid sale"`
- L139 · case · `trail=" from LAX Bid · Mon 30 Nov"`
- L140 · domain-name · `note="Ended unsold. It can be offered again, or returned to lax.art from the lot."`
- L145 · case · `lead="Sold in LAX Bid"`
- L151 · case · `Open lot in LAX Bid`

**`apps/web/src/components/admin/lots/use-lot-actions.tsx`**

- L173 · domain-name · `title: 'Return ${lot.title} to lax.art?',`
- L175 · domain-name · `"If the artwork has a lax.art listing, it is reopened as a draft, and nothing goes live until you publish it in LAX Admin. If it was never listed there, only th`
- L175 · related · `"If the artwork has a lax.art listing, it is reopened as a draft, and nothing goes live until you publish it in LAX Admin. If it was never listed there, only th`
- L176 · domain-name · `confirmLabel: "Return to lax.art",`
- L262 · domain-name · `label: "Return to lax.art…",`

**`apps/web/src/components/admin/people-detail-shell.tsx`**

- L67 · related · `/** Holds a LAX Admin role now, which makes the account staff even when its role is client. */`

**`apps/web/src/components/admin/people/email-delivery/lift-email-block-dialog.tsx`**

- L251 · case · `stay stopped until {who} turns them on in Settings › Alerts or LAX Account › Email`

**`apps/web/src/components/admin/people/staff-access-review-list.tsx`**

- L48 · related · `/** LAX Admin's roles, offered when the review is narrowed to LAX Admin. */`
- L56 · related · `* when; ending soon (or waiting for LAX Admin) in amber.`
- L91 · related · `* and LAX Admin, since when and until when, and their last sign-in. Views for everyone and for`
- L190 · related · `description="Every staff member's roles in Bid admin and LAX Admin, when each started and ends, and when they last signed in."`
- L235 · related · `label: filters.product === "shop" ? "LAX Admin role" : "Bid admin role",`

**`apps/web/src/components/admin/people/staff-directory-list.tsx`**

- L69 · related · `// Everyone listed here is staff by role, so the LAX Admin flag changes nothing.`

**`apps/web/src/components/admin/people/staff-role-actions.ts`**

- L5 · related · `* section and the add-role dialog take one, so they work the same for Bid admin and LAX Admin.`

**`apps/web/src/components/admin/people/staff-roles-section.tsx`**

- L208 · related · `/** The same person's LAX Admin roles, managed from the same staff record. */`
- L221 · related · `title: "LAX Admin roles",`
- L223 · related · `"What they can do in LAX Admin: the permissions of every role added together. Changes apply within a minute.",`
- L224 · related · `empty: (name) => 'No LAX Admin roles. ${name} cannot sign in to LAX Admin.',`

**`apps/web/src/components/admin/people/use-person-actions.tsx`**

- L44 · related · `/** Holds a LAX Admin role now: staff even when 'role' is client. */`

**`apps/web/src/components/admin/private-sales/artwork-option.tsx`**

- L26 · domain-name · `return "A lax.art draft is linked. It can't be published while a deal holds the artwork.";`

**`apps/web/src/components/admin/private-sales/register-artwork-picker.tsx`**

- L12 · case · `const PRINT_NOTE = "Only originals can be sold privately. Prints are sold in runs on LAX Shop.";`
- L69 · case · `: "Originals only. Prints are sold in runs on LAX Shop.";`

**`apps/web/src/components/admin/sale-detail/sale-atg-card.tsx`**

- L35 · related · `* on LAX Auctions; the ATG actions are for staff who manage ATG, the capability the ATG routes`
- L75 · related · `Open on LAX Auctions`

**`apps/web/src/components/admin/sale-detail/sale-detail-shell.tsx`**

- L218 · domain-name · `label: atg ? "View on lax.bid" : "View on site",`

**`apps/web/src/components/admin/sale-detail/tabs/atg-close-prompt.tsx`**

- L81 · domain-name · `? "Until you close it, lax.bid says bidding has closed and results are to follow. "`
- L83 · domain-name · `Closing shows the results on lax.bid and starts settlement. Closing can't be undone.`

**`apps/web/src/components/admin/sale-detail/tabs/atg-tab.tsx`**

- L181 · domain-name · `? "Published on lax.bid"`
- L393 · domain-name · `title="Published on lax.bid"`

**`apps/web/src/components/admin/sale-detail/tabs/sale-on-atg-empty-state.tsx`**

- L7 · related · `title="Registrations are on LAX Auctions"`
- L8 · related · `description="Bidders register and bid on LAX Auctions, so this sale has nothing here."`

**`apps/web/src/components/admin/sale-form/steps/identity-step.tsx`**

- L111 · domain-name · `description="How the sale appears at the top of the lax.bid homepage when it is featured."`

**`apps/web/src/components/admin/sales/sale-row-actions.ts`**

- L45 · domain-name · `label: "View on lax.bid",`

**`apps/web/src/components/admin/sales/use-sale-atg-actions.tsx`**

- L28 · related · `* sale's page on LAX Auctions is for everyone who can see the sale; every other action needs the`
- L71 · related · `label: "Open on LAX Auctions",`

**`apps/web/src/components/admin/settings/staff-two-factor-policy.tsx`**

- L63 · related · `description="Applies to everyone with a staff role in Bid admin and LAX Admin."`

**`apps/web/src/components/admin/unlinked-originals/block-unlinked-publishing.tsx`**

- L11 · related · `* so nothing changes until staff turn it on; the matching switch for lax.art is in LAX Admin.`
- L38 · case · `? "Unlinked originals can no longer be published in LAX Bid"`
- L39 · case · `: "Unlinked originals can be published in LAX Bid again",`
- L53 · case · `title="Publishing in LAX Bid"`

**`apps/web/src/components/admin/unlinked-originals/unlinked-originals-list.tsx`**

- L9 · case · `bid: "LAX Bid",`
- L10 · domain-name · `lax_art: "lax.art",`
- L38 · related · `// A lot opens its page here; a lax.art artwork is linked in LAX Admin, which this app cannot open.`
- L67 · domain-name · `description="Link each one before turning on the switches in LAX Bid and LAX Admin. A lot is replaced by offering the artwork at auction from its Zoho record in`
- L67 · case · `description="Link each one before turning on the switches in LAX Bid and LAX Admin. A lot is replaced by offering the artwork at auction from its Zoho record in`
- L67 · related · `description="Link each one before turning on the switches in LAX Bid and LAX Admin. A lot is replaced by offering the artwork at auction from its Zoho record in`
- L72 · case · `{ label: "On LAX Bid", value: COUNT.format(counts.bid), numeric: true },`
- L73 · domain-name · `{ label: "On lax.art", value: COUNT.format(counts.laxArt), numeric: true },`

**`apps/web/src/lib/admin/atg/action-hint.ts`**

- L6 · domain-name · `return "Published on lax.bid. Unpublish it on the sale overview to move bidding to ATG.";`

**`apps/web/src/lib/admin/atg/close-confirm.ts`**

- L5 · domain-name · `"Closes the auction on ATG. This cannot be undone from LAX. Results keep updating for 7 days afterwards. If no lots sold, this sale becomes free to publish on l`

**`apps/web/src/lib/admin/catalog/sale-table-row.ts`**

- L30 · related · `/** The sale's page on LAX Auctions, once staff have entered it. */`

**`apps/web/src/lib/admin/data-requests/data-request-timeline.ts`**

- L49 · case · `"data_export.requested": { title: () => "Requested in LAX Account" },`

**`apps/web/src/lib/admin/data-requests/sent-copy.ts`**

- L31 · case · `how: "A secure download in LAX Account",`

**`apps/web/src/lib/admin/domain-event-labels.ts`**

- L347 · related · `"user.lax_auctions_joined": "Joined via LAX Auctions",`

**`apps/web/src/lib/admin/email-delivery/email-delivery-copy.ts`**

- L74 · case · `bid: "LAX Bid",`
- L75 · case · `shop: "LAX Shop",`
- L76 · domain-name · `art: "lax.art",`
- L77 · case · `account: "LAX Account",`

**`apps/web/src/lib/admin/home-page/load-home-page-settings-page.ts`**

- L13 · case · `return { sellingImageKey: null, loadError: "LAX Bid did not answer. Try again in a moment." };`

**`apps/web/src/lib/admin/load-admin-staff-detail.ts`**

- L25 · related · `* Holds a LAX Admin role now. Fails closed: when the roles could not be read the account is`
- L29 · related · `/** The LAX Admin roles for the roles section; null when they could not be read. */`
- L40 · related · `// Someone with LAX Admin roles only is staff too: their roles are managed on this record.`

**`apps/web/src/lib/admin/load-staff-products.ts`**

- L20 · related · `* The staff tools offered in Bid admin's product switcher: Bid admin, plus LAX Admin when its`
- L21 · related · `* address is configured and the Bid API says this person holds a Shop staff role. LAX Admin`

**`apps/web/src/lib/admin/lots/lax-art-return.ts`**

- L36 · domain-name · `return '${title} is back on lax.art as a draft';`

**`apps/web/src/lib/admin/people/staff-access-review.vm.ts`**

- L40 · related · `{ value: "shop", label: "LAX Admin" },`
- L157 · related · `/** "Bid admin", "LAX Admin". */`

**`apps/web/src/lib/admin/people/staff-roles.vm.ts`**

- L22 · related · `* engine, its own table) and each role's name and job. Bid admin and LAX Admin each have one, so`
- L27 · related · `/** "Bid admin", "LAX Admin". */`
- L40 · related · `toolLabel: "LAX Admin",`
- L44 · related · `/** A held role as the screens get it: its period, and whether LAX Admin has applied it yet. */`
- L93 · related · `/** "Since Sat 3 Oct · Until Mon 30 Nov", or what LAX Admin has still to apply. */`
- L95 · related · `/** Ends within {@link STAFF_ROLE_ENDING_SOON_DAYS} days, or waits for LAX Admin. */`

**`apps/web/src/lib/admin/private-sales/deal-artwork.vm.ts`**

- L26 · domain-name · `note: "The gallery doesn't hold it, so nothing in Zoho or on lax.art can sell it. No hold is needed.",`

**`apps/web/src/lib/admin/sales/load-sale-registrations-page.ts`**

- L15 · related · `/** ATG runs the sale: bidders register and bid on LAX Auctions, so LAX holds none of them. */`

**`apps/web/src/lib/admin/sales/sale-atg-actions.ts`**

- L19 · related · `/** The sale's page on LAX Auctions, once staff have entered its link. */`

**`apps/web/src/lib/admin/sales/sale-atg-card.vm.ts`**

- L40 · related · `/** The sale's page on LAX Auctions, once staff have entered its link. */`
- L174 · domain-name · `text: "ATG auction ended, nothing sold. It can be sold on lax.bid.",`
- L222 · related · `// Not published yet, so there is no page on LAX Auctions to open.`

**`apps/web/src/lib/admin/sales/sale-state-line.ts`**

- L64 · domain-name · `note: note("can be sold on lax.bid"),`

**`apps/web/src/lib/admin/staff-email-change.ts`**

- L54 · case · `return "Change your own address from LAX Account";`

**`apps/web/src/lib/admin/unlinked-originals/load-unlinked-originals-page.ts`**

- L11 · case · `"LAX Bid did not answer. Try again in a moment.";`

**`apps/web/src/lib/atg/admin-atg-errors.ts`**

- L8 · domain-name · `"This sale is published on lax.bid. Unpublish it on the sale overview before pushing to ATG.",`

**`apps/web/src/lib/atg/sale-link-lock.ts`**

- L4 · related · `* Why a sale cannot be given a LAX Auctions link, or null when it can. The API refuses the same`
- L10 · related · `if (view.saleCancelled) return "A cancelled sale cannot have a LAX Auctions link.";`
- L12 · domain-name · `return "This sale is bid on lax.bid, so it has no LAX Auctions link.";`
- L12 · related · `return "This sale is bid on lax.bid, so it has no LAX Auctions link.";`

**`packages/artwork-register-contracts/src/bid-item.ts`**

- L13 · related · `* Everything here is pure: the worker reads Zoho and writes the register, LAX Admin and LAX Bid`
- L35 · related · `/** How the lot prefill and LAX Admin name it. */`
- L289 · related · `* 'LAX_Consignor': the client's name and LAX client reference (their LAX Admin client id), or`

**`packages/artwork-register-contracts/src/catalogue-holds.ts`**

- L591 · case · `'LAX Shop cannot apply this: ${input.message} LAX keeps its current values. Change it back in Zoho, or ask a Print manager.',`

**`packages/artwork-register-contracts/src/catalogue-migration.ts`**

- L90 · related · `"Keep one main run on the original in LAX Admin; make the others companions or end them",`

**`packages/artwork-register-contracts/src/code-registry.ts`**

- L308 · related · `* catalogue sync and LAX Admin both check against this, so a code already printed on issued stock`

**`packages/artwork-register-contracts/src/consignor-agreement.ts`**

- L5 · related · `* docs/design/decision-pack-2026-11-17.md). A consignor is a client in LAX Admin; each agreement`
- L22 · case · `lax_bid: "LAX Bid",`
- L23 · domain-name · `lax_art: "lax.art",`

**`packages/artwork-register-contracts/src/inventory-peer-client.ts`**

- L32 · related · `* One way for LAX Admin and LAX Bid to ask each other to do their half of a move. Both products`

**`packages/artwork-register-contracts/src/lax-listing.ts`**

- L71 · related · `* The picklist value for each key. Places that read the same in LAX Admin take the chip's label,`
- L83 · domain-name · `sold_lax_art: "Sold on lax.art",`
- L84 · case · `sold_bid_sale: "Sold in LAX Bid",`

**`packages/artwork-register-contracts/src/lock-messages.ts`**

- L4 · related · `* contract owns the wording so LAX Admin, LAX Bid and the APIs all say the same thing.`
- L48 · domain-name · `live_on_lax_art: { label: "Open on lax.art", target: "lax_art_listing" },`
- L49 · case · `in_bid_sale: { label: "Open lot in LAX Bid", target: "bid_lot" },`
- L74 · domain-name · `return "This artwork is live on lax.art. Take it off lax.art first, or use Offer at auction to move it.";`
- L76 · case · `return 'This artwork is in a LAX Bid sale${bidSaleWhere(detail)}. Withdraw the lot there first.';`
- L90 · domain-name · `return "Prints are sold in runs on LAX Shop, not on lax.art or at auction.";`
- L90 · case · `return "Prints are sold in runs on LAX Shop, not on lax.art or at auction.";`
- L94 · domain-name · `return "Watches, jewellery and objects are offered at auction or in a private sale, not on lax.art.";`

**`packages/artwork-register-contracts/src/move-originals.ts`**

- L6 · related · `* Moving an original between lax.art and LAX Bid. LAX Admin starts a move to auction and LAX Bid`
- L24 · related · `/** What LAX Admin tells staff while LAX Bid's address and credential are not set on this environment. */`
- L26 · case · `"LAX Bid isn't connected to LAX Admin yet, so artworks can't be offered at auction from here.";`
- L26 · related · `"LAX Bid isn't connected to LAX Admin yet, so artworks can't be offered at auction from here.";`
- L213 · domain-name · `"This lot is still in a sale. Withdraw it, or wait until it ends unsold, before returning it to lax.art.",`
- L216 · domain-name · `has_winner: "This lot has a winning bidder, so the artwork cannot go back to lax.art.",`

**`packages/artwork-register-contracts/src/qc-ready-to-pack.ts`**

- L30 · related · `/** A frame sold with the print is still open in LAX Admin. */`

**`packages/artwork-register-contracts/src/qr-content.ts`**

- L40 · address · `/** A scheme ('https://'), 'www.', or a host name with a dot ('lax.art/…'). */`

**`packages/artwork-register-contracts/src/sold-while-live.ts`**

- L75 · domain-name · `unpublish_lax_art: "Unpublish from lax.art",`
- L80 · domain-name · `open_lax_art: "Open the lax.art artwork",`
- L124 · domain-name · `return "on lax.art";`
- L126 · case · `return 'in a LAX Bid sale${lot}';`
- L128 · case · `return 'offered to the next bidder for LAX Bid lot${lotNumber == null ? "" : ' ${lotNumber}'}';`

**`packages/artwork-register-contracts/src/where-it-is.ts`**

- L37 · domain-name · `draft_lax_art: { label: "Draft on lax.art", tone: "info", marker: "hollow" },`
- L38 · domain-name · `lax_art: { label: "On lax.art", tone: "success", marker: "filled" },`
- L39 · case · `draft_bid_lot: { label: "Draft lot in LAX Bid", tone: "info", marker: "hollow" },`
- L40 · case · `bid_sale: { label: "In a LAX Bid sale", tone: "info", marker: "filled" },`
- L51 · domain-name · `lax_art: "lax.art",`
- L52 · case · `bid_sale: "LAX Bid",`
- L58 · domain-name · `lax_art: "On lax.art",`
- L59 · case · `bid_sale: "In LAX Bid",`

**`packages/artwork-register-contracts/src/zoho-status.ts`**

- L64 · related · `* worker logs its alert on this one and LAX Admin's Sync health tab shows its notice.`

**`packages/domain/src/staff-state-words.ts`**

- L36 · domain-name · `lax: "lax.bid",`

**`packages/staff-ui/README.md`**

- L4 · related · `**LAX Admin** ('apps/shop-admin') and **Bid admin** ('apps/web/src/app/admin'). Each tool keeps its`
- L78 · related · `light mode, its dark-surface value #a5b7e9 in dark mode); neutral ink for LAX Admin, which has no`

**`packages/staff-ui/src/display/route-error-state.tsx`**

- L28 · related · `/** The staff tool's overview: "/admin" in Bid admin, "/overview" in LAX Admin. */`

**`packages/staff-ui/src/lib/staff-layer.tsx`**

- L6 · related · `/** The product a staff surface belongs to, for its accent: navy for Bid, none for LAX Admin. */`
- L9 · related · `/** The accent a staff tool carries: navy for Bid admin, none (ink) for LAX Admin. */`

**`packages/staff-ui/src/lib/staff-status-tones.ts`**

- L5 · related · `* (CRF-7). Payment, refund and publishing states mean the same thing in Bid admin and LAX Admin,`

**`packages/staff-ui/src/shell/staff-products.ts`**

- L12 · case · `description: "LAX Bid: sales, lots, bidders and payments",`
- L16 · related · `name: "LAX Admin",`
- L17 · domain-name · `description: "lax.art and LAX Shop: catalogue, orders, editorial",`
- L17 · case · `description: "lax.art and LAX Shop: catalogue, orders, editorial",`

**`packages/staff-ui/src/shell/staff-shell.tsx`**

- L71 · related · `* The frame every staff page renders in, for both LAX Admin and Bid admin: a slim grouped nav on`

**`packages/staff-ui/src/shell/theme.ts`**

- L4 · related · `* Theme for a staff app that has no theme system of its own (LAX Admin). The server reads the`

## A7. Hosted sign-in (auth) (63 occurrences)


**`apps/auth/src/container/mount-white-label-sign-in.ts`**

- L39 · related · `* Composition root for LAX Auctions (white-label) sign-in. Nothing is mounted while`

**`apps/auth/src/env.ts`**

- L66 · address · `* 'https://lax.bid=http://web:3000,https://account.lax.bid=http://account:3040'. Only an exact`
- L444 · case · `"IDENTITY_DELETION_ELIGIBILITY_PRODUCTS must include bid in NODE_ENV=production: every environment runs LAX Bid",`
- L591 · address · `if (host === "test-shop.lax.bid") return "https://test-shop-admin.lax.bid";`
- L592 · address · `if (host === "shop.lax.bid") return "https://shop-admin.lax.bid";`
- L602 · address · `if (host === "test-shop.lax.bid") return "https://test-art.lax.bid";`
- L603 · address · `if (host === "shop.lax.bid" || host === "shop.lax.art") return "https://www.thelax.art";`

**`apps/auth/src/infrastructure/build-drizzle-database.ts`**

- L55 · related · `// A new user and the records that belong to it (the Terms it accepted, a LAX Auctions joined`

**`apps/auth/src/infrastructure/delivery-origin-overrides.ts`**

- L40 · address · `'"${entry}" must be <https origin>=<http or https origin>, each without a path (for example https://lax.bid=http://web:3000)',`

**`apps/auth/src/infrastructure/user-creation-records-adapter.ts`**

- L71 · related · `/** The "joined via LAX Auctions" event, for an account created from the LAX Auctions pages. */`
- L95 · related · `* LAX Auctions pages, the "joined via LAX Auctions" event. Each commits atomically with the user`

**`apps/auth/src/lax-account-origin.ts`**

- L2 · address · `export const DEFAULT_LAX_ACCOUNT_ORIGIN = "https://account.lax.bid";`

**`apps/auth/src/routes/white-label-sign-in.routes.ts`**

- L21 · related · `/** Where a refused request is sent: a page that explains it and links back to LAX Auctions. */`

**`apps/auth/src/services/device-product-names.ts`**

- L5 · case · `{ name: "LAX Account", clientId: REGISTERED_OIDC_CLIENT_IDS.LAX_ACCOUNT_WEB },`
- L6 · case · `{ name: "LAX Bid", clientId: REGISTERED_OIDC_CLIENT_IDS.LAX_BID_WEB },`
- L7 · case · `{ name: "LAX Shop", clientId: REGISTERED_OIDC_CLIENT_IDS.LAX_SHOP_WEB },`
- L8 · domain-name · `{ name: "lax.art", clientId: REGISTERED_OIDC_CLIENT_IDS.LAX_ART_WEB },`

**`apps/auth/src/services/white-label-sign-in/white-label-sign-in.config.ts`**

- L61 · related · `* LAX Auctions' own address, for the way back from LAX sign-in. The first allowed return host,`

**`apps/auth/src/services/white-label-sign-in/white-label-sign-in.env.ts`**

- L17 · related · `* Environment for signing people in to LAX Auctions (the auction platform's white-label site)`
- L37 · address · `ATG_SSO_RETURN_HOSTS: z.preprocess(commaList, z.array(z.string()).default(["auctions.lax.bid"])),`

**`apps/auth/src/services/white-label-sign-in/white-label-sign-in.policy.ts`**

- L4 · related · `* Who may be signed in to LAX Auctions, in one place.`

**`apps/auth/src/services/white-label-sign-in/white-label-sign-in.ports.ts`**

- L64 · related · `* Tells Bid that a LAX Auctions token was issued. Fire and forget: 'record' returns at once, never`

**`packages/auth/src/hosted-auth/browser/login.entry.ts`**

- L21 · related · `// on LAX Auctions, where the person came from; email and password sign-in does not.`

**`packages/auth/src/hosted-auth/browser/sign-up-via.ts`**

- L6 · related · `* What the page tells the issuer about where the person came from. Only the LAX Auctions value`

**`packages/auth/src/hosted-auth/browser/sign-up.entry.ts`**

- L11 · related · `// buttons alike: the statement it showed and, on LAX Auctions, where the person came from.`

**`packages/auth/src/hosted-auth/browser/social-errors.ts`**

- L8 · case · `return "There's already a LAX Account for this email. Sign in the way you usually do.";`

**`packages/auth/src/hosted-auth/chrome.ts`**

- L96 · related · `/** LAX Auctions keeps Bid's colour but names itself. */`

**`packages/auth/src/hosted-auth/copy.ts`**

- L10 · case · `accountName: "LAX Account",`
- L15 · domain-name · `oneAccountProducts: { bid: "LAX Bid", shop: "LAX Shop", art: "lax.art" },`
- L15 · case · `oneAccountProducts: { bid: "LAX Bid", shop: "LAX Shop", art: "lax.art" },`
- L19 · case · `titles: { signIn: "Sign in to LAX Account", signUp: "Create your LAX Account" },`
- L37 · case · `"LAX Account is provided by London Auction Xchange LTD and London Art Exchange Ltd.",`
- L41 · case · `noAccount: "Don't have a LAX Account?",`
- L42 · case · `haveAccount: "Already have a LAX Account?",`
- L47 · case · `lead: "By creating a LAX Account you agree to the",`
- L59 · case · `bid: "LAX Bid",`
- L61 · related · `auctions: "LAX Auctions",`
- L62 · case · `shop: "LAX Shop",`
- L63 · related · `shopAdmin: "LAX Shop Admin",`
- L64 · domain-name · `art: "lax.art",`

**`packages/auth/src/hosted-auth/flow-context.ts`**

- L186 · related · `* Selling and LAX Auctions are read only for a real Bid sign-in: the registered Bid client with an authorize request`
- L226 · related · `* The link between sign-in and sign-up. A page that shows a trusted context (LAX Auctions) keeps`

**`packages/auth/src/hosted-auth/pages/login.ts`**

- L143 · related · `? { description: "Staff sign-in for LAX Shop Admin.", showDestination: false }`

**`packages/auth/src/hosted-auth/pages/two-factor-setup.ts`**

- L41 · related · `? 'LAX Shop Admin and other staff tools require ${HOSTED_COPY.twoStep.name} on your ${HOSTED_COPY.accountName}.'`

**`packages/auth/src/hosted-auth/passkey-copy.ts`**

- L15 · case · `"That passkey isn't linked to a LAX Account any more. Sign in another way, then add a new one in Security.",`
- L61 · case · `backToAccount: "Back to LAX Account",`
- L64 · case · `"This device already has a passkey for your LAX Account. You can use it to sign in.",`
- L73 · case · `expired: "Go back to LAX Account and try again.",`
- L80 · case · `save: "Save and go back to LAX Account",`
- L95 · case · `addPasskey: "Add a passkey in LAX Account",`

**`packages/auth/src/hosted-auth/scopes.ts`**

- L6 · related · `"shop.admin": "Use LAX Admin",`
- L10 · case · `export const UNKNOWN_SCOPE_DESCRIPTION = "Use other parts of your LAX Account";`

**`packages/auth/src/hosted-auth/view.ts`**

- L16 · related · `/** LAX Auctions, when single sign-on is on: where "Back to LAX Auctions" goes. */`

## A9. Server messages, scripts and logs (620 occurrences)


**`apps/account/package.json`**

- L5 · case · `"description": "LAX Account portal BFF",`

**`apps/account/src/app/globals.css`**

- L31 · domain-name · `(as .lax-logo does in Bid, Shop and lax.art), so a change to the text ink never recolours it. */`

**`apps/account/src/server/config.ts`**

- L61 · case · `throw new Error("Invalid LAX Account environment");`

**`apps/api/src/container.ts`**

- L236 · related · `/** LAX Auctions sign-in reads and saves the bidder through the one profile service. */`

**`apps/api/src/container/adapters/drizzle-admin-user-suspender.ts`**

- L83 · address · `supportContactEmail: this.hooks?.accountSuspendedSupportEmail ?? "support@lax.bid",`

**`apps/api/src/container/container-slices.ts`**

- L338 · related · `/** LAX Auctions sign-in: the bidder details Identity may put in the platform's token. */`
- L343 · related · `/** LAX Auctions sign-in recording: Identity reports each token it issues. */`
- L650 · related · `/** Machine-authenticated Identity LAX Auctions bidder-profile boundary. */`
- L656 · related · `/** Machine-authenticated Identity LAX Auctions sign-in recording boundary. */`

**`apps/api/src/container/create-buyer-default-services.ts`**

- L53 · address · `accountSuspendedSupportEmail: env.EMAIL_REPLY_TO?.trim() || "support@lax.bid",`

**`apps/api/src/container/create-onsite-event-services.ts`**

- L51 · address · `env.OPS_SUPPORT_EMAIL ?? "events@lax.bid",`

**`apps/api/src/container/create-platform-identity-services.ts`**

- L184 · address · `supportContactEmail: env.OPS_SUPPORT_EMAIL ?? "events@lax.bid",`
- L212 · address · `supportContactEmail: env.OPS_SUPPORT_EMAIL ?? "events@lax.bid",`

**`apps/api/src/container/create-user-profile-services.ts`**

- L205 · address · `accountSuspendedSupportEmail: env.EMAIL_REPLY_TO?.trim() || "support@lax.bid",`

**`apps/api/src/container/create-user-route-services.ts`**

- L107 · related · `/** Saves the name and mobile LAX Auctions sign-in needs (built once in the container). */`

**`apps/api/src/env.ts`**

- L120 · related · `/** Where LAX Admin lives; links from the artwork register's messages to an artwork's record open there. */`
- L172 · related · `* The day LAX Auctions recording starts (an ISO date-time), the same value in the API and the`
- L211 · address · `EMAIL_FROM: z.string().default("LAX <no-reply@mail.lax.bid>"),`
- L309 · address · `/** Must match the web app callback route registered in the Xero developer portal (e.g. https://lax.bid/admin/integrations/xero/callback). */`
- L570 · address · `/** Server-side GTM tagging endpoint (e.g. https://gtm.lax.bid). Prod-only marketing events. */`

**`apps/api/src/infrastructure/email-notification.channel.ts`**

- L33 · address · `const SUPPORT_EMAIL = "support@lax.bid";`

**`apps/api/src/infrastructure/http-art-listing.gateway.ts`**

- L12 · domain-name · `message: "Moving artworks to lax.art is not set up in this environment yet.",`

**`apps/api/src/infrastructure/staff-administrators.ts`**

- L10 · related · `* Each admin's administrators as notice recipients: Bid's from its own roster, LAX Admin's from`
- L11 · related · `* the directory of LAX Admin roles.`

**`apps/api/src/lib/onsite-event-check-in-token.ts`**

- L61 · address · `const base = (micrositeUrl?.trim() || "https://event.lax.bid").replace(/\/$/, "");`

**`apps/api/src/lib/open-graph-image.ts`**

- L5 · address · `const USER_AGENT = "LAXBot/1.0 (+https://lax.bid/press)";`

**`apps/api/src/middleware/bid-scope-policy.ts`**

- L10 · related · `* Read-only scope LAX Admin exchanges for to ask which staff tools the signed-in person can`

**`apps/api/src/middleware/dangerous-staff-actions.ts`**

- L15 · related · `* LAX Admin (Shop) has its own list in apps/shop-api and is not covered here.`

**`apps/api/src/routes/admin/staff-access.routes.ts`**

- L44 · related · `* read-only 'lax.staff.tools.read' token LAX Admin exchanges for on the person's behalf. With the`
- L45 · related · `* tools come the Failed jobs sources the person can read, so LAX Admin links to Failed jobs only`

**`apps/api/src/routes/admin/staff-roles.routes.ts`**

- L91 · related · `* LAX Admin roles on the same staff record: one person's roles and what is waiting for LAX Admin`

**`apps/api/src/routes/internal-identity-auctions-bidder-profile.routes.ts`**

- L12 · related · `* Answers Identity's question "what may LAX Auctions be told about this bidder?". Machine`

**`apps/api/src/routes/internal-identity-lax-auctions-sign-in.routes.ts`**

- L16 · related · `* Identity reports that it issued a LAX Auctions token. Machine authenticated like the other`

**`apps/api/src/routes/onsite-events.ts`**

- L51 · address · `const apiPublicUrl = (container.env?.API_PUBLIC_URL ?? "https://api.lax.bid").replace(/\/$/, "");`

**`apps/api/src/services/admin-user.service.ts`**

- L93 · related · `/** Which of these accounts hold a LAX Admin role now, for the staff-target rule in the UI. */`
- L279 · related · `* Every target must exist, and staff accounts (a Bid staff role or any LAX Admin role) are`

**`apps/api/src/services/admin/admin-staff-email-change.service.ts`**

- L210 · case · `message: "Change your own email address from LAX Account, not from the staff tools",`

**`apps/api/src/services/admin/admin-two-factor-reset.service.ts`**

- L26 · related · `* holding a Bid staff role or a LAX Admin role) can only be reset by a platform admin (a`

**`apps/api/src/services/admin/admin-user-list-query.service.ts`**

- L8 · related · `/** A list row with whether the account holds a LAX Admin role now. */`

**`apps/api/src/services/admin/atg-admin.service.ts`**

- L101 · domain-name · `message: "This sale is published on lax.bid. Unpublish it there before pushing to ATG.",`
- L121 · domain-name · `"This sale is published on lax.bid. Unpublish it there before changing ATG settings.",`
- L161 · related · `return { code: "sale_cancelled", message: "A cancelled sale cannot have a LAX Auctions link." };`
- L166 · domain-name · `message: "This sale is bid on lax.bid, so it has no LAX Auctions link.",`
- L166 · related · `message: "This sale is bid on lax.bid, so it has no LAX Auctions link.",`

**`apps/api/src/services/admin/failed-jobs/sources/integration-registry.ts`**

- L87 · related · `"Reads the Zoho record again and, if its quality check has passed, moves the print on in LAX Admin. A print already moved is left alone.",`

**`apps/api/src/services/admin/staff-access-admin.service.ts`**

- L92 · related · `* follows the Bid session itself, which is what Bid enforces on arrival; LAX Admin follows the`
- L106 · related · `* show the rows to ("Open in Failed jobs" on a LAX Admin record that is not in Zoho).`

**`apps/api/src/services/admin/staff-target.ts`**

- L6 · related · `* enough: someone who holds only LAX Admin roles has no Bid staff profile and reads as a client,`
- L7 · related · `* so the account also counts as staff when it holds any Bid staff role or any LAX Admin`

**`apps/api/src/services/auctions-sign-in/auctions-bidder-profile.service.ts`**

- L6 · related · `* Bid's part of a LAX Auctions sign-in: the bidder details the token carries, decided by the`

**`apps/api/src/services/auctions-sign-in/auctions-sign-in.ports.ts`**

- L4 · related · `* The bidder as LAX Auctions sign-in sees them: Bid's profile plus Identity's verified phone.`

**`apps/api/src/services/auctions-sign-in/profile-accounts.adapter.ts`**

- L10 · related · `* Reads and saves through the Bid profile service, so LAX Auctions sees the same name, mobile`

**`apps/api/src/services/interfaces/admin-routes/admin-satellite-routes.ts`**

- L170 · related · `/** A person's LAX Admin roles on the same staff record, and changes to them. */`

**`apps/api/src/services/interfaces/atg-admin-service.ts`**

- L79 · related · `* Saves the sale's page on LAX Auctions; null clears it. Setting a link is refused for a sale`

**`apps/api/src/services/interfaces/private-sale-deal-desk.ts`**

- L105 · related · `/** The artwork's record in LAX Admin, for people who run deals; 'null' without LAX Admin's address. */`

**`apps/api/src/services/interfaces/user-routes/index.ts`**

- L31 · related · `/** LAX Auctions (white-label) sign-in: saving the name and mobile it needs. */`

**`apps/api/src/services/interfaces/user-routes/user-auctions-sign-in-http.ts`**

- L4 · related · `/** The bidder's own part of LAX Auctions (white-label) sign-in. */`
- L6 · related · `/** Saves the name and mobile LAX Auctions needs to the Bid profile. */`

**`apps/api/src/services/inventory/auction-draft-lot.service.ts`**

- L102 · related · `/** The draft lot that holds a record's place, for LAX Admin's "Where it is". */`
- L150 · case · `"This artwork already has a lot in another LAX Bid sale. Delete or withdraw that lot first.",`
- L169 · case · `"LAX Bid has no house seller account set up yet, so it cannot make lots from the register.",`
- L182 · case · `"This artwork already has a lot in another LAX Bid sale. Delete or withdraw that lot first.",`

**`apps/api/src/services/inventory/lot-catalogue.service.ts`**

- L21 · related · `/** The machine acts with the authority of the staff who asked in LAX Admin. */`
- L59 · case · `refusal: { error: "no_listing", message: "This artwork has no lot in LAX Bid." },`
- L72 · case · `"This lot is no longer a draft in a sale that has not started, so it is not changed from Zoho. Edit it in LAX Bid if it should change.",`

**`apps/api/src/services/inventory/return-lot-to-lax-art.service.ts`**

- L38 · related · `const CREATE_FROM_ZOHO_HINT = "Create it from the Zoho record in LAX Admin first.";`
- L42 · domain-name · `"This artwork was consigned on LAX Bid and has no lax.art record, so only the register was updated.";`
- L42 · case · `"This artwork was consigned on LAX Bid and has no lax.art record, so only the register was updated.";`

**`apps/api/src/services/lax-auctions/lax-auctions-sign-in.service.ts`**

- L7 · related · `* Records that LAX Account issued a LAX Auctions token for a person. The time is Bid's own clock.`

**`apps/api/src/services/offer-lock-lot-lifecycle-recording.service.ts`**

- L17 · related · `"Link this artwork to its Zoho record before publishing it. Originals come from Zoho: offer the artwork at auction from its record in LAX Admin.";`

**`apps/api/src/services/onsite-event-public-rsvp.service.ts`**

- L239 · domain-name · `message: "Create a lax.bid account to reserve your spot",`
- L245 · domain-name · `message: "This invitation is for active lax.bid clients",`

**`apps/api/src/services/private-sale-deal/deal-lock-links.ts`**

- L7 · related · `/** Where LAX Admin lives: its From Zoho record page says where an artwork is and links on from there. */`
- L78 · related · `/** The record page in LAX Admin for an artwork, when LAX Admin's address is configured. */`

**`apps/api/src/services/private-sale-deal/deal-query.service.ts`**

- L85 · related · `/** The address of an artwork's record in LAX Admin. */`

**`apps/api/src/services/staff/lax-admin-role-expiry.service.ts`**

- L11 · related · `* Ends LAX Admin roles whose end date has passed. The roles already give nothing in LAX Admin;`
- L12 · related · `* this asks LAX Admin to record each end and tells the people involved, as Bid's own expiry does.`

**`apps/api/src/services/staff/lax-admin-roles.service.ts`**

- L20 · related · `/** One LAX Admin role as the staff record shows it. */`
- L22 · related · `/** The assignment id, or the request's for a role LAX Admin has not added yet. */`
- L29 · related · `/** A change asked for that LAX Admin has not applied yet. */`
- L36 · related · `/** Other active LAX Admin administrators; zero means this person's cannot go. */`
- L65 · related · `/** The person's roles as they will be once LAX Admin applies what was asked for. */`
- L80 · related · `* A person's LAX Admin roles on their Bid staff record: what they hold, what is waiting for LAX`
- L82 · related · `* Admin applies (the shared engine, LAX Admin's table) before it is asked for, then the person`
- L83 · related · `* and LAX Admin's administrators are told. Who may call each is decided by the route's guard.`
- L161 · related · `message: "You cannot change your own LAX Admin role",`

**`apps/api/src/services/staff/staff-roles-admin.service.ts`**

- L42 · related · `/** One LAX Admin role as the access review lists it. */`
- L53 · related · `/** LAX Admin roles held or starting later. */`
- L192 · related · `* last signed in. Someone with LAX Admin roles only is listed too.`

**`apps/art/package.json`**

- L5 · domain-name · `"description": "lax.art gallery storefront",`

**`apps/art/scripts/check-prerendered-routes.mjs`**

- L24 · domain-name · `console.log("check-prerendered-routes: lax.art was not built in this run; skipped.");`

**`apps/art/src/app/base.css`**

- L32 · domain-name · `(packages/branding/public/lax-system.css), so lax.art draws the same ink, grey, red and green`
- L40 · domain-name · `lax.art has no accent yet, so the product accent is the primary neutral. */`

**`apps/art/src/env.server.ts`**

- L57 · domain-name · `"LAX_BID_PUBLIC_URL or WEB_ORIGIN is required in production for lax.art cross-product links.",`

**`apps/event/README.md`**

- L1 · address · `# LAX opening-event RSVP ('event.lax.bid')`
- L3 · address · `Static Vite microsite for the LAX 001 opening invitation. Ops shares 'https://event.lax.bid#rsvp' directly.`
- L9 · domain-name · `1. **Email** — enter lax.bid account email (no password)`
- L14 · domain-name · `Any registered lax.bid client can RSVP.`
- L18 · address · `After RSVP, guests receive 'https://event.lax.bid/pass/{token}'.`

**`apps/event/index.html`**

- L15 · address · `<link rel="canonical" href="https://event.lax.bid/">`
- L26 · address · `<meta property="og:url" content="https://event.lax.bid/">`
- L27 · address · `<meta property="og:image" content="https://event.lax.bid/events/lax001/hero.jpg">`
- L32 · address · `<meta name="twitter:image" content="https://event.lax.bid/events/lax001/hero.jpg">`
- L56 · address · `"url": "https://lax.bid"`
- L58 · address · `"url": "https://event.lax.bid/",`
- L59 · address · `"image": "https://event.lax.bid/events/lax001/hero.jpg",`
- L105 · address · `<a href="https://lax.bid" target="_blank" rel="noopener" class="brand-header__link">`
- L112 · case · `<td align="center" valign="middle" bgcolor="#F2F1DF" class="content-pad" style="background-color:#F2F1DF;padding-top:18px;padding-bottom:4px;font-family:Montser`
- L232 · case · `<td align="left" valign="top" bgcolor="#F2F1DF" class="intro-copy content-pad reveal" style="background-color:#F2F1DF;padding-top:0;padding-bottom:0;font-family`
- L286 · address · `<a class="catalogue-cta__link" data-catalogue-link href="https://lax.bid/sales?deliveryMode=onsite" target="_blank" rel="noopener">Browse onsite lots on lax.bid`
- L286 · domain-name · `<a class="catalogue-cta__link" data-catalogue-link href="https://lax.bid/sales?deliveryMode=onsite" target="_blank" rel="noopener">Browse onsite lots on lax.bid`
- L316 · case · `<h3 class="programme-item__title">LAX Bid Launch Gala — The Night Begins</h3>`
- L376 · address · `<a class="rsvp-support__email" data-events-email href="mailto:events@lax.bid">events@lax.bid</a>`
- L409 · address · `<a href="https://lax.bid" target="_blank" rel="noopener noreferrer" class="brand-footer__link">`
- L428 · identifier · `<a data-social="instagram" href="https://www.instagram.com/lax.bid" class="event-footer-socials__link" target="_blank" rel="noopener noreferrer" aria-label="Lon`
- L450 · address · `<a data-footer-site href="https://lax.bid" class="event-footer-socials__site" target="_blank" rel="noopener noreferrer">lax.bid</a>`
- L450 · domain-name · `<a data-footer-site href="https://lax.bid" class="event-footer-socials__site" target="_blank" rel="noopener noreferrer">lax.bid</a>`

**`apps/event/src/api-error-messages.ts`**

- L31 · domain-name · `return "Create a lax.bid account to reserve your spot.";`
- L34 · domain-name · `return "This invitation is for active lax.bid clients.";`

**`apps/event/src/apply-event-content.ts`**

- L53 · domain-name · `anchor.textContent = 'Browse ${config.linkedSaleTitle} on lax.bid';`

**`apps/event/src/config.ts`**

- L21 · address · `"https://cdn.lax.bid";`
- L31 · address · `return configured ?? "https://api.lax.bid";`
- L37 · address · `(import.meta.env.DEV ? "http://localhost:3000" : "https://lax.bid");`
- L40 · address · `(import.meta.env.DEV ? "http://localhost:3003" : "https://event.lax.bid");`
- L46 · address · `export const EVENTS_EMAIL = "events@lax.bid";`
- L117 · identifier · `instagram: "https://www.instagram.com/lax.bid",`

**`apps/event/src/event-hub.ts`**

- L89 · address · `logoLink.href = "https://lax.bid";`
- L173 · address · `logoLink.href = "https://lax.bid";`

**`apps/event/src/rsvp-calendar.ts`**

- L25 · address · `const uid = '${slug}-opening@lax.bid';`
- L30 · case · `"PRODID:-//LAX Bid//Opening Event//EN",`

**`apps/event/src/rsvp-form.ts`**

- L118 · domain-name · `"This invitation is for active lax.bid clients. Contact our events team if you need assistance.",`
- L126 · address · `"RSVPs for this event are now closed. Contact events@lax.bid for assistance.",`
- L184 · domain-name · `"Enter the email address registered on lax.bid. We will match your details and take you straight to confirmation — no password required.",`
- L236 · domain-name · `fragment.append(el("p", "rsvp-lead", "We do not yet have a lax.bid account for this address."));`
- L240 · domain-name · `list.append(el("li", undefined, "Create your lax.bid account (takes about two minutes)."));`

**`apps/shop-admin/package.json`**

- L5 · case · `"description": "LAX Shop staff admin BFF",`

**`apps/shop-admin/src/app/globals.css`**

- L14 · related · `/* Colours: LAX Admin keeps no palette of its own. The shared @auction/ui colour names`
- L16 · related · `@auction/staff-ui/theme.css, which aliases the LAX system layer, so LAX Admin and Bid admin draw`

**`apps/shop-admin/src/components/shop-admin-shell.client.tsx`**

- L127 · related · `if (!current) throw new Error("LAX Admin must be in the product list");`

**`apps/shop-api/src/admin-route-deps.ts`**

- L211 · related · `/** LAX Admin › Orders › Delivery quotes: send a price and carrier, or turn a request down. */`

**`apps/shop-api/src/application/alerts/alert-ports.ts`**

- L55 · related · `/** What LAX Admin shows about the release list. */`

**`apps/shop-api/src/application/framing/edition-framing.service.ts`**

- L81 · related · `* Framing on an edition, in LAX Admin: reads how an edition is sold with respect to framing and`

**`apps/shop-api/src/application/home-cover/home-cover.ports.ts`**

- L47 · related · `* The pictures a cover may be made from: those already on the Shop's media (uploaded in LAX Admin`

**`apps/shop-api/src/application/leads/leads.service.ts`**

- L54 · related · `/** Guest leads for LAX Admin: the list with counts per tab, and one lead's record. */`

**`apps/shop-api/src/application/legacy-thelax/import-legacy-thelax.service.ts`**

- L111 · domain-name · `return 'Browse original artworks and editions ${subject} from the lax.art collection, with details on each artist, medium and availability.';`

**`apps/shop-api/src/application/legacy-thelax/legacy-thelax-blocks.ts`**

- L10 · identifier · `const LEGACY_HOSTS = new Set(["thelax.art", "www.thelax.art", "lax.art", "www.lax.art"]);`
- L10 · address · `const LEGACY_HOSTS = new Set(["thelax.art", "www.thelax.art", "lax.art", "www.lax.art"]);`

**`apps/shop-api/src/application/legacy-thelax/legacy-thelax-url-map.ts`**

- L22 · address · `export const LEGACY_BID_ARCHIVE_URL = "https://lax.bid/archive";`

**`apps/shop-api/src/application/order-invoice.ts`**

- L186 · case · `Author: model.supplier[0] ?? "LAX Shop",`
- L197 · case · `doc.fillColor(INK).font("Helvetica-Bold").fontSize(18).text("LAX Shop", left, 56);`

**`apps/shop-api/src/application/ports/artwork-consignor.ports.ts`**

- L34 · related · `* The consignor store bound to one unit of work, so the new link, the LAX Admin audit row and`

**`apps/shop-api/src/application/ports/artwork-register-review.ports.ts`**

- L233 · related · `/** The catalogue-master sync's passes (dry run), as LAX Admin's Last check reads them. */`

**`apps/shop-api/src/application/ports/code-registry.ports.ts`**

- L6 · related · `/** The registries as LAX Admin lists them, with when each entry was added. */`
- L13 · related · `/** What LAX Admin reads about the registries, outside any write. */`

**`apps/shop-api/src/application/ports/consignor-agreement.ports.ts`**

- L11 · related · `/** What LAX Admin reads about a consignor's agreements, outside any write. */`
- L24 · related · `* the LAX Admin audit row and the idempotency record commit together or not at all.`

**`apps/shop-api/src/application/ports/help.repository.ts`**

- L41 · related · `/** Help centre content: what lax.art reads, and what LAX Admin edits. */`

**`apps/shop-api/src/application/ports/shop-staff-roster.ts`**

- L4 · related · `/** One LAX Admin role a person holds for a period, with who gave it, when and why. */`

**`apps/shop-api/src/application/ports/sold-attention.ports.ts`**

- L45 · related · `/** One row in LAX Admin's audit log. */`

**`apps/shop-api/src/application/ports/staff-member.reader.ts`**

- L3 · related · `/** A staff member who may use LAX Admin now, with every role in force. */`
- L11 · related · `/** Null when the person holds no LAX Admin role in force (or their access was removed). */`

**`apps/shop-api/src/application/ports/staff-name.reader.ts`**

- L1 · related · `/** Display names for LAX Admin staff, by identity subject. People without a name are left out. */`

**`apps/shop-api/src/application/ports/stock-location.ports.ts`**

- L9 · related · `/** What LAX Admin reads about stock locations, outside any write. */`
- L35 · related · `* history, its domain events, the LAX Admin audit row and the idempotency record commit together`

**`apps/shop-api/src/application/print-fulfilment/confirm-print.service.ts`**

- L61 · case · `return { status: "pending_confirmation", note: "Issued to LAX Account when you confirm" };`

**`apps/shop-api/src/create-shop-api-scheduler.ts`**

- L156 · domain-name · `"lax.art catalogue refresh failed after a Zoho listing update",`
- L170 · domain-name · `input.log.warn({ err: error }, "lax.art catalogue refresh failed after a gallery sale"),`

**`apps/shop-api/src/domain/shop-media-upload-policy.ts`**

- L19 · related · `/** Kinds staff upload in LAX Admin. Application images arrive only through an artist's own form. */`

**`apps/shop-api/src/env.ts`**

- L149 · related · `* The worker's Zoho mirror modes, read here only to word LAX Admin's "Mirrored to Zoho" badge`
- L232 · related · `* Requests one client address may make a minute. Unset keeps the default of 120. LAX Admin makes`
- L261 · related · `* sold in the gallery from LAX Admin's "Record a sale made outside the shop" dialog. Off until`
- L331 · address · `/** lax.art endpoint that drops cached editorial reads, e.g. https://lax.art/api/revalidate. */`

**`apps/shop-api/src/errors/edition-framing-rejected-error.ts`**

- L16 · related · `/** An edition's framing refused as a whole; names each field at fault so LAX Admin can mark it. */`

**`apps/shop-api/src/errors/framing-rejected-error.ts`**

- L16 · related · `/** A framing option refused as a whole; names every field at fault so LAX Admin can mark each. */`

**`apps/shop-api/src/errors/home-cover-rejected-error.ts`**

- L12 · related · `/** A cover refused as a whole; names each field at fault so LAX Admin can mark it. */`

**`apps/shop-api/src/errors/home-features-rejected-error.ts`**

- L12 · related · `/** A featured list refused as a whole; names each row at fault so LAX Admin can mark it. */`

**`apps/shop-api/src/infrastructure/alerts/create-shop-alert-runtime.ts`**

- L102 · related · `/** One row per published edition release and what its alert did, for LAX Admin. */`

**`apps/shop-api/src/infrastructure/alerts/release-alert-send-log.store.ts`**

- L61 · related · `* The release-alert send log for LAX Admin (design LA-3, L2 and L3): one row per published edition`

**`apps/shop-api/src/infrastructure/alerts/shop-alert-publishing.ts`**

- L83 · related · `/** How many people are on the release list, for LAX Admin. */`

**`apps/shop-api/src/infrastructure/drizzle-admin-people-lists.reader.ts`**

- L78 · related · `* The people lists in LAX Admin: clients, staff and the audit log. Each searches, filters, sorts`
- L245 · related · `// Staff are named by their profile name, else their email, as in LAX Admin.`

**`apps/shop-api/src/infrastructure/drizzle-catalogue-copy.ts`**

- L77 · domain-name · `throw new CatalogueCopyRefusedError("There is no lax.art listing for this artwork.");`
- L82 · domain-name · `"This listing is live on lax.art, so it is not changed from Zoho automatically.",`

**`apps/shop-api/src/infrastructure/drizzle-code-registry.ts`**

- L19 · related · `* One name per Zoho artist, by one rule wherever LAX Admin shows or stores it: the register's most`

**`apps/shop-api/src/infrastructure/drizzle-edition-run.repository.ts`**

- L135 · domain-name · `"Buyer prints need an original on lax.art. Link the original or set buyers to 0",`

**`apps/shop-api/src/infrastructure/drizzle-lax-art-offer.ts`**

- L134 · domain-name · `if (!artist) throw new LaxArtArtistRefusedError("Choose an existing lax.art artist.");`
- L151 · domain-name · `'Zoho artist code ${code} belongs to another lax.art artist. Choose that artist.',`
- L237 · domain-name · `if (!artwork) throw new Error("The lax.art draft was not saved");`

**`apps/shop-api/src/infrastructure/drizzle-qc-ready-to-pack.ts`**

- L28 · related · `* Moves the print's production task through the same repository LAX Admin uses, so the version,`

**`apps/shop-api/src/infrastructure/drizzle-shop-staff-roster.ts`**

- L145 · related · `* LAX Admin's roster in Postgres. Each change runs in its own transaction (a savepoint inside a`

**`apps/shop-api/src/infrastructure/drizzle-zoho-link.ts`**

- L444 · domain-name · `throw new ZohoLinkRefusedError("Only an original on lax.art can be linked to Zoho.");`
- L539 · case · `"This artwork is in a LAX Bid sale. Withdraw the lot there before removing the link.",`
- L578 · domain-name · `"Another lax.art artwork was linked to this Zoho record a moment ago. Check again.",`

**`apps/shop-api/src/infrastructure/edition-runs/drizzle-edition-run-detail.reader.ts`**

- L84 · related · `/** A run in the shape LAX Admin reads; a stored run that breaks the rules reads as null. */`

**`apps/shop-api/src/infrastructure/gallery/gallery-sale-commands.ts`**

- L14 · related · `* The gallery sale commands LAX Admin's routes call: each one runs the writer in one shop`

**`apps/shop-api/src/infrastructure/grant-staff-role.ts`**

- L9 · related · `/** LAX Admin's roster on 'db' (a transaction when the caller holds one). */`
- L15 · related · `* Gives a person a LAX Admin role, for the ops CLI and seeds. Roles they already hold stay: the`

**`apps/shop-api/src/infrastructure/home-cover/drizzle-home-cover.pictures.ts`**

- L23 · related · `* The Shop's own pictures: uploads LAX Admin confirmed (never an artist's application image) and`

**`apps/shop-api/src/infrastructure/http-art-cache-invalidator.ts`**

- L53 · domain-name · `throw new Error('lax.art revalidation responded ${response.status}');`

**`apps/shop-api/src/infrastructure/register-original-offers.ts`**

- L38 · domain-name · `"Link this artwork to its Zoho record before publishing it. Originals come from Zoho: use Link to Zoho record on the artwork page, or Link lax.art in From Zoho.`

**`apps/shop-api/src/infrastructure/scheduler/process-staff-access-inbox.runner.ts`**

- L22 · related · `* Applies one Bid-emitted staff access event to LAX Admin's roster: a grant adds the role, a`

**`apps/shop-api/src/infrastructure/seed/demo-shop-states-seed.ts`**

- L17 · related · `*   written by the same original sale writer LAX Admin uses.`
- L338 · domain-name · `missing: 'reserved original: no lax.art original "${DEMO_RESERVED_ORIGINAL_SLUG}" (seeded by seed:catalogue)',`

**`apps/shop-api/src/infrastructure/seed/demo-staff-queues-seed.ts`**

- L2 · related · `* Gives LAX Admin's Shop work lists an item to show, through the code staff and Stripe use:`
- L9 · related · `*   LAX Admin offers no Stripe link and a staff retry never reaches Stripe) and a refund of them can`
- L84 · related · `// LAX Admin never links to a Stripe page that does not exist and no staff action calls Stripe.`

**`apps/shop-api/src/infrastructure/seed/edition-orders-seed.ts`**

- L6 · related · `/** The buyer of the demo orders; they exist so LAX Admin's pick list has prints to pack. */`
- L104 · related · `* One paid order for each numbered demo run, so LAX Admin has prints to pick and pack, and the`

**`apps/shop-api/src/infrastructure/seed/editorial-showcase-seed.ts`**

- L56 · domain-name · `{ text: "lax.art is the London Art Exchange’s home for " },`
- L320 · domain-name · `"Every original on lax.art is sold directly by the London Art Exchange gallery team, by enquiry and invoice.",`
- L659 · address · `audioUrl: "https://media.lax.art/podcast/studio-light.mp3",`
- L687 · address · `videoUrl: "https://media.lax.art/film/inside-the-studio",`
- L736 · domain-name · `headline: "Welcome to lax.art",`

**`apps/shop-api/src/infrastructure/seed/gallery-sale-e2e-seed.ts`**

- L2 · related · `* The fixture prints listing and client for the gallery print sale browser gate in LAX Admin`

**`apps/shop-api/src/infrastructure/seed/local-admin-staff-seed.ts`**

- L2 · related · `* Grants one LAX Admin staff role to each existing dev-seed account (packages/db`
- L21 · address · `{ role: "shop_admin", email: "admin@lax.bid" },`
- L22 · address · `{ role: "catalogue_editor", email: "staff-catalogue@lax.bid" },`
- L24 · address · `{ role: "editor", email: "staff-catalogue@lax.bid" },`
- L25 · address · `{ role: "operations", email: "staff-operations@lax.bid" },`
- L26 · address · `{ role: "finance", email: "accountant@lax.bid" },`
- L27 · address · `{ role: "account_manager", email: "staff-advisor@lax.bid" },`
- L28 · address · `{ role: "broker", email: "gallery-admin@lax.bid" },`

**`apps/shop-api/src/infrastructure/seed/release-alert-sends-seed.ts`**

- L2 · related · `* Fixture releases for LAX Admin's release-alert send log (docs/design/staff-gaps-delivery-zoho-`

**`apps/shop-api/src/infrastructure/seed/stock-location-e2e-seed.ts`**

- L2 · related · `* Fixture artworks for the stock location browser gate in LAX Admin (docs/design/stock-location.md),`
- L123 · related · `note: "Seeded for the LAX Admin browser checks",`

**`apps/shop-api/src/infrastructure/seed/zoho-mirror-badge-seed.ts`**

- L2 · related · `* Fixture records for LAX Admin's "Mirrored to Zoho" badge (docs/design/staff-gaps-delivery-zoho-`

**`apps/shop-api/src/infrastructure/seed/zoho-sandbox-test-seed.ts`**

- L3 · address · `* end to end on the TEST environment (test-shop-admin.lax.bid) without attaching a real artist:`
- L304 · case · `"agreement: the test consignor's current agreement does not cover LAX Bid today; left as staff set it",`

**`apps/shop-api/src/infrastructure/shop-staff-active-roles.sql.ts`**

- L23 · related · `* The LAX Admin roles a staff member holds in force right now, as an array (empty when none),`

**`apps/shop-api/src/infrastructure/stripe-shop-checkout.gateway.ts`**

- L159 · case · `? { description: 'LAX Shop order ${input.orderReference}' }`

**`apps/shop-api/src/plugins/shop-admin-auth.ts`**

- L16 · related · `/** Every LAX Admin role in force, in role order. */`

**`apps/shop-api/src/presenters/delivery-regions.presenter.ts`**

- L42 · related · `/** What LAX Admin edits: the same, and every country the restricted list can name. */`

**`apps/shop-api/src/presenters/home-cover.presenter.ts`**

- L50 · related · `/** What LAX Admin shows for the cover: the picture, its words and what was measured. */`
- L81 · related · `/** The cover as LAX Admin's routes use it: every result already in the shape the screen reads. */`

**`apps/shop-api/src/routes/admin/v1/art-cache-invalidation.ts`**

- L34 · domain-name · `request.log.warn({ err: error }, "lax.art editorial cache invalidation failed");`
- L54 · domain-name · `request.log.warn({ err: error, scope }, "lax.art catalogue cache invalidation failed");`

**`apps/shop-api/src/routes/admin/v1/inventory-moves.routes.ts`**

- L184 · domain-name · `request.log.warn({ err: error }, "lax.art catalogue cache invalidation failed");`

**`apps/shop-api/src/routes/internal/inventory-zoho-print-catalogue.routes.ts`**

- L36 · case · `message: "Applying Zoho's print catalogue to LAX Shop is not set up.",`
- L56 · case · `"LAX Shop still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax), so it does not take Zoho's values.",`
- L71 · case · `message: "Applying Zoho's print catalogue to LAX Shop is not set up.",`

**`apps/shop-api/src/scripts/rehearse-staging-stripe-webhook.ts`**

- L15 · address · `const storefrontUrl = (process.env.SHOP_STOREFRONT_URL ?? "https://test-shop.lax.bid").replace(`

**`apps/shop-api/src/scripts/report-lax-admin-roles.ts`**

- L9 · related · `* Dry run of LAX Admin's move to several roles per person: every staff member's role now, their`

**`apps/shop-api/src/scripts/sale-authority.ts`**

- L16 · address · `throw new Error("--operator is required (e.g. ops:you@lax.bid)");`

**`apps/shop-api/src/scripts/seed-gallery-sale-e2e.ts`**

- L3 · related · `* Writes the gallery print sale fixture listing and client for LAX Admin's browser gate`

**`apps/shop-api/src/scripts/seed-local-admin-staff.ts`**

- L3 · related · `* Grants one LAX Admin staff role to each existing dev-seed account`

**`apps/shop-api/src/scripts/seed-release-alert-sends.ts`**

- L3 · related · `* Writes the release-alert send log's fixture releases, one per status, for LAX Admin's browser`

**`apps/shop-api/src/scripts/seed-stock-location-e2e.ts`**

- L3 · related · `* Writes the stock location fixture artworks and location for LAX Admin's browser gate`

**`apps/shop-api/src/scripts/seed-zoho-mirror-badge.ts`**

- L3 · related · `* Writes the "Mirrored to Zoho" badge's fixture orders, one per state, for LAX Admin's browser`

**`apps/shop-identity/src/env.ts`**

- L8 · address · `/** One shop-identity deployment per storefront hostname (D37): shop.lax.art and www.thelax.art. */`

**`apps/shop/package.json`**

- L5 · case · `"description": "LAX Shop storefront for staging OIDC flows",`

**`apps/shop/src/app/base.css`**

- L30 · case · `(packages/branding/public/lax-system.css), so LAX Shop draws the same ink, grey, red and green`
- L169 · domain-name · `(--color-surface-paper, from --brand-paper), so Shop and lax.art match in both themes. */`

**`apps/web/src/lib/auth/auctions-sign-in.server.ts`**

- L6 · related · `if (!issuer) throw new Error("OIDC_ISSUER_URL is required for LAX Auctions sign-in");`

**`apps/worker/src/container/create-worker-container.ts`**

- L609 · address · `adminEmailAddress: env.ADMIN_EMAIL_ADDRESS ?? "admin@lax.bid",`
- L610 · address · `supportContactEmail: env.EMAIL_REPLY_TO ?? "support@lax.bid",`
- L762 · address · `const adminEmailAddress = env.ADMIN_EMAIL_ADDRESS ?? "admin@lax.bid";`
- L857 · address · `supportContactEmail: env.EMAIL_REPLY_TO ?? "support@lax.bid",`

**`apps/worker/src/env.ts`**

- L58 · address · `EMAIL_FROM: z.string().default("LAX <no-reply@mail.lax.bid>"),`
- L60 · address · `* Each product's From address as JSON, e.g. '{"bid":"alerts@mail.lax.bid"}'. A bare address`
- L61 · address · `* is sent under the product's name ("LAX Bid <alerts@mail.lax.bid>"); a product without an`
- L81 · related · `* The day LAX Auctions recording starts (an ISO date-time), the same value in the API and the`
- L230 · related · `* nightly pass reports it in LAX Admin; 'live' writes. Never 'live' unless set on purpose.`
- L351 · related · `/** lax.art and LAX Admin public addresses, for the link on the Zoho Product. */`
- L507 · address · `z.string().email().default("collections@lax.bid"),`
- L694 · domain-name · `"STORAGE_DRIVER must be s3 in production when ZOHO_ARTWORK_SYNC_MODE is live, so Zoho pictures are stored where lax.art serves them from",`

**`apps/worker/src/integrations/atg/atg-sold-register.ts`**

- L23 · domain-name · `if (state === "lax_art") return "Sold on ATG but now listed on lax.art";`

**`apps/worker/src/integrations/atg/atg-sync-service.ts`**

- L83 · domain-name · `"This sale is published on lax.bid. Unpublish it there before pushing to ATG.";`

**`apps/worker/src/integrations/crm/crm-event-mappers.ts`**

- L140 · case · `product: "LAX Bid" | "LAX Shop";`
- L493 · case · `purchase: { product: "LAX Bid", paid: false },`
- L701 · case · `purchase: { product: "LAX Shop", paid: true },`

**`apps/worker/src/integrations/crm/crm-field-constants.ts`**

- L62 · case · `export const CRM_LEAD_SOURCE_SIGN_UP = "LAX Account sign-up";`
- L63 · case · `export const CRM_LEAD_SOURCE_BID_ENQUIRY = "LAX Bid enquiry";`
- L64 · case · `export const CRM_LEAD_SOURCE_BID_PRIVATE_SALE_ENQUIRY = "LAX Bid private sale enquiry";`
- L65 · case · `export const CRM_LEAD_SOURCE_SHOP_GUEST = "LAX Shop guest";`
- L67 · case · `export const CRM_LEAD_SOURCE_SHOP_ENQUIRY = "LAX Shop enquiry";`

**`apps/worker/src/integrations/crm/crm-held-deal.ts`**

- L17 · case · `if (!purchase || (purchase.product !== "LAX Bid" && purchase.product !== "LAX Shop")) {`

**`apps/worker/src/integrations/crm/handlers/crm-deal-sync-handler.ts`**

- L127 · case · `[intent.purchase?.product === "LAX Bid" || intent.eligibility === "bid"`

**`apps/worker/src/integrations/zoho/artwork/listing/compute-zoho-listing.ts`**

- L30 · related · `* The listing for one original, from the same "Where it is" derivation LAX Admin draws, plus the`

**`apps/worker/src/integrations/zoho/artwork/listing/listing-links.ts`**

- L6 · related · `/** LAX Admin, for a draft listing and for the register record. */`

**`apps/worker/src/integrations/zoho/artwork/listing/listing-presenters.ts`**

- L35 · case · `export const SOLD_ON_ATG_DETAIL = "Sold in LAX Bid (ATG)";`

**`apps/worker/src/integrations/zoho/artwork/location/zoho-location-fields.ts`**

- L14 · related · `* What the Product should show: the location as LAX Admin reads it (a retired one is marked), or`

**`apps/worker/src/integrations/zoho/artwork/status/zoho-status-sync.ts`**

- L251 · related · `// and an Administrator reopens the sale in LAX Admin if it was a mistake.`
- L456 · related · `* The Status LAX wants, from the same "Where it is" place LAX Admin draws. A withdrawn artwork`

**`apps/worker/src/integrations/zoho/artwork/zoho-artwork-writeback-service.ts`**

- L26 · related · `/** The skip reasons, shared with LAX Admin's "Mirrored to Zoho" read. */`

**`apps/worker/src/integrations/zoho/catalogue/catalogue-live-apply.ts`**

- L248 · case · `message: answer.refusal?.message ?? "LAX Shop refused the change.",`

**`apps/worker/src/integrations/zoho/catalogue/catalogue-sync-metrics.ts`**

- L50 · case · `help: "Zoho catalogue records refused by LAX Shop in the newest live pass because PRINT_CATALOGUE_MASTER is still lax",`

**`apps/worker/src/integrations/zoho/catalogue/catalogue-sync-service.ts`**

- L539 · case · `"Zoho catalogue record not applied: LAX Shop still masters the print catalogue",`
- L767 · case · `"Zoho catalogue sync is live but LAX Shop still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax): nothing was applied; set PRINT_CATALOGUE_MASTER=zoho o`

**`apps/worker/src/integrations/zoho/catalogue/drizzle-derived-code-registry.reader.ts`**

- L63 · related · `// One rule for the sync and LAX Admin (the registry screens check new codes against the same).`

**`apps/worker/src/integrations/zoho/fulfilment/fulfilment-triggers.ts`**

- L15 · related · `* '@auction/types', beside the skip reasons, so LAX Admin's "Mirrored to Zoho" read uses the same`

**`apps/worker/src/integrations/zoho/fulfilment/order-facts.ts`**

- L45 · related · `/** The order's dispatch or collection, as staff record it in LAX Admin. */`

**`apps/worker/src/integrations/zoho/fulfilment/order-mirror.ts`**

- L111 · related · `* Dispatch_Fulfilments record with the prints in the parcel. Staff do the work in LAX Admin;`
- L450 · related · `// LAX Admin is where these are recorded; one blanked there is cleared in Zoho too.`

**`apps/worker/src/integrations/zoho/zoho-token-health.ts`**

- L7 · related · `* Keeps how the Zoho token refresh is doing where LAX Admin's Sync health tab reads it, and`

**`apps/worker/src/jobs/payout-statement.renderer.ts`**

- L86 · case · `doc.fontSize(18).text("LAX Bid", { continued: false });`
- L160 · address · `env.PAYOUT_STATEMENT_CONTACT_EMAIL ?? env.EMAIL_REPLY_TO ?? env.EMAIL_FROM ?? "support@lax.bid";`

**`apps/worker/src/projectors/lax-auctions-use.ts`**

- L99 · related · `/** Keeps Bid's record of LAX Auctions use in step with Identity's joined, merge and erase events. */`

**`apps/worker/src/projectors/lib/projector.types.ts`**

- L88 · related · `/** LAX Admin's public address, for alerts about Shop orders; without it they carry no link. */`
- L107 · related · `/** Bid's record of LAX Auctions use, on the transaction a projector event runs in. */`

**`apps/worker/src/projectors/notification-fanout/unapplied-money-fanout.ts`**

- L33 · related · `"A Shop buyer paid after their order had closed and its prints were released. Nothing was refunded. Open the order in LAX Admin, then refund the buyer or reinst`
- L35 · related · `"A Shop buyer paid an amount that is not their order's total. Nothing was applied: the order was closed, its prints released and its basket restored. Open the o`
- L37 · related · `"A Shop buyer paid in a payment session that is not the one their order was opened with. Nothing was applied: the order is still waiting for payment and no stoc`
- L39 · related · `"A Shop buyer paid, but the print held for their order was no longer reserved for it (it may have gone to another order). Nothing was applied: the order was clo`
- L41 · related · `"A Shop order that was already paid received a second payment, in a different payment session. Nothing was applied to the order. Open the order in LAX Admin and`
- L43 · case · `"An original sold in LAX Shop that was already paid received a second payment, through its payment link. Nothing was applied to the sale. Find the sale in Shop `
- L45 · related · `"A Shop buyer paid for an artwork that Zoho says is Sold or Reserved, while its sale was paused. Nothing was applied or fulfilled: the order was closed, its pri`
- L49 · related · `"Stripe shows a Shop buyer's checkout as paid, but the payment could not be read or confirmed, so it was not applied. The order was closed and its prints releas`
- L83 · related · `/** The Shop order the money was paid for, when it is one's: its id, for the link to LAX Admin. */`
- L123 · related · `* LAX Admin's public address: a Shop order's task links to its page there, never to Bid admin.`
- L124 · related · `* Without it the alert still names LAX Admin and the order, and carries no link.`
- L132 · related · `// A Shop order's task is handled in LAX Admin, on its own origin, never in Bid admin.`
- L148 · related · `// A Shop order with no LAX Admin address has no link to give, and a payment for an order that`

**`apps/worker/src/projectors/payout-transfer-failed-notify.ts`**

- L57 · address · `const webOrigin = ctx.webOrigin?.replace(/\/$/, "") ?? "https://lax.bid";`

**`apps/worker/src/projectors/zoho-artwork-writeback-projector.ts`**

- L5 · related · `/** The consumer whose ledger LAX Admin reads for an artwork's "Mirrored to Zoho" badge. */`

**`apps/worker/src/projectors/zoho-fulfilment-projector.ts`**

- L5 · related · `/** The consumer whose ledger LAX Admin reads for an order's "Mirrored to Zoho" badge. */`

**`apps/worker/src/workers/register-compliance-workers.ts`**

- L118 · address · `supportContactEmail: env.EMAIL_REPLY_TO ?? "support@lax.bid",`

**`packages/db/drizzle/0098_onsite_event_platform.sql`**

- L56 · address · `'events@lax.bid',`
- L57 · address · `'https://event.lax.bid',`

**`packages/db/drizzle/0227_staff_saved_views.sql`**

- L3 · related · `-- LAX Admin in shop_staff_saved_view (written by apps/shop-api). The owner is the Identity`

**`packages/db/drizzle/0234a_rollback.sql`**

- L1 · related · `-- Drops the staff-entered LAX Auctions sale link. Buttons then fall back to the White Label home.`

**`packages/db/drizzle/0245_shop_artist_application.sql`**

- L2 · related · `-- application is written on lax.art by a signed-in LAX Account, reviewed in LAX Admin, and on`

**`packages/db/drizzle/0248_lax_admin_staff_roles.sql`**

- L1 · related · `-- LAX Admin moves to the role model Bid admin uses: several roles per person, each with an`

**`packages/db/drizzle/0248_rollback.sql`**

- L4 · related · `-- role is Read-only loses LAX Admin access, which the single-role model cannot express. Second`
- L22 · related · `-- An invitation keeps one LAX Admin role, as the previous release accepts: Editor and`

**`packages/db/drizzle/0317_zoho_listing_sync_run.sql`**

- L2 · related · `-- listing in Zoho against LAX and corrects drift, so LAX Admin's "Last check" can show it.`

**`packages/db/drizzle/0328_rollback.sql`**

- L2 · related · `-- nothing reads them yet, so the Shop and LAX Admin keep working (LAX Admin's Delivery regions`

**`packages/db/drizzle/0328_shop_delivery_regions.sql`**

- L1 · address · `-- Where LAX Shop delivers: the four regions with lax.bid/shipping's lead times (working days after`

**`packages/db/drizzle/0331_shop_framing_catalogue.sql`**

- L9 · related · `-- it as right, in LAX Admin first. Triggers hold that rule in the database whatever writes the`

**`packages/db/drizzle/0366_zoho_sync_health.sql`**

- L1 · related · `-- Zoho sync health for LAX Admin: one row the worker keeps with the sync modes it runs with and how`

**`packages/db/drizzle/0404_artwork_stock_location.sql`**

- L3 · related · `--   artwork_location       the controlled list staff keep in LAX Admin. Names are unique ignoring`

**`packages/db/drizzle/0411_zoho_catalogue_sync.sql`**

- L11 · related · `--                                how much it read. LAX Admin's Last check reads it.`

**`packages/db/drizzle/0414_shop_gallery_sale.sql`**

- L2 · related · `-- the gallery print sale only). Staff record a print sold in person in LAX Admin's "Record a sale`

**`packages/db/drizzle/0427_lax_auctions_use.sql`**

- L1 · related · `-- Bid's record of who has used LAX Auctions: one row per person, keyed by the Identity subject id,`
- L2 · related · `-- with when their account was created during a LAX Auctions sign-in and the first and latest time`

**`packages/db/drizzle/0427_rollback.sql`**

- L2 · related · `-- table on every LAX Auctions sign-in. Dropping it loses who joined or first signed in, and that`

**`packages/db/drizzle/0430_lax_auctions_joined_outbox_index.sql`**

- L1 · related · `-- At most one "joined via LAX Auctions" event per account, so it can only be written once and only`

**`packages/db/scripts/seed-worker-role-contract-probes.ts`**

- L47 · address · `email: "worker-role-contract-probe@lax.bid.local",`
- L63 · address · `email: "worker-role-contract-probe@lax.bid.local",`
- L136 · address · `VALUES (${PROBE_SHOP_GUEST_ID}, 'worker-role-contract-guest@lax.bid.local')`
- L140 · address · `VALUES (${PROBE_USER_ID}, 'worker-role-contract-probe@lax.bid.local', 'Worker Role Probe')`

**`packages/db/src/migrate-roles.ts`**

- L111 · related · `/** Each LAX Admin role a staff member holds, with its period. */`
- L176 · related · `* Gallery print sales (0414): LAX Admin records the sale, then marks it paid in full or cancels it`
- L185 · related · `* The Zoho catalogue sync's report (0411): written by the worker, read by LAX Admin (shop_app).`
- L197 · related · `/** The flip (0413): the hold store and LAX's code registries. The worker writes; LAX Admin reads. */`
- L203 · related · `* Consignor agreements (0407): only LAX Admin (shop_app) records what a consignor agreed and who`
- L209 · related · `* Stock location (0404): only LAX Admin (shop_app) keeps the list and records moves. The Bid API`
- L269 · related · `* reads LAX Admin roles from them.`
- L324 · related · `* Who has used LAX Auctions (migration 0427). api_app records a sign-in (insert, then update the`
- L807 · related · `* The CRM integration's own records, read by LAX Admin's leads view to show whether each lead`
- L822 · related · `* LAX Admin reviews the artwork register: shop_app reads the records and the Zoho sync results,`
- L843 · related · `* collection or maker code in LAX Admin (INSERT, SELECT). Never UPDATE or DELETE: an entry is`
- L852 · related · `* "Zoho says Sold" items: LAX Admin reads them (the pause check, the Needs attention list) and`
- L880 · related · `* Stock location (0404): LAX Admin keeps the list of locations (add, rename, retire: never`
- L892 · related · `* Consignor agreements (0407, ZI-5): LAX Admin adds agreements and their new versions, and marks a`
- L1012 · related · `* LAX Admin (shop_app) keeps the list and records the moves.`
- L1190 · related · `* results, its passes and its ledger of records read (INSERT, SELECT, UPDATE). LAX Admin reads the`
- L1204 · related · `* settled in place). Never deleted: the cut-over is kept as its own record. LAX Admin and the Bid`
- L1406 · related · `/** Who has used LAX Auctions: the row only describes the person (migration 0427). */`
- L1626 · related · `* Bid's LAX Admin role requests are open until LAX Admin settles them, which the Bid API reads`

**`packages/db/src/schema/artwork-location.ts`**

- L15 · related · `* The places an artwork can physically be, kept by staff in LAX Admin. Retired rather than`

**`packages/db/src/schema/atg-sync.ts`**

- L61 · related · `/** The sale's page on the LAX Auctions White Label, entered by staff; null falls back to its home. */`

**`packages/db/src/schema/consignor-agreement.ts`**

- L19 · related · `* What a consignor (a client in LAX Admin) agreed: where LAX may offer their works, from and`

**`packages/db/src/schema/lax-auctions-use.ts`**

- L5 · related · `* One row per person who has used LAX Auctions (migration 0427): when their account was created`
- L6 · related · `* during a LAX Auctions sign-in, and the first and latest time LAX Account signed them in there.`

**`packages/db/src/schema/lax-staff-access-directory.ts`**

- L35 · related · `* Cross-product read model of each LAX Admin role assignment (D36), maintained by a trigger on`
- L36 · related · `* 'shop_staff_role_assignment'. Bid admin reads it to show and check a person's LAX Admin roles;`

**`packages/db/src/schema/shop-artist-application.ts`**

- L34 · related · `* on lax.art by a signed-in LAX Account and reviewed in LAX Admin. Rows are never deleted: a`

**`packages/db/src/schema/shop-commerce.ts`**

- L40 · related · `* recorded by staff in LAX Admin, 0414).`
- L1322 · related · `* The LAX Admin roles each staff member holds, each for a period. Capabilities are the union of`
- L1799 · related · `* A print sold in the gallery and recorded by staff in LAX Admin (0414): the shop order it made`
- L2196 · related · `/** A table view a LAX Admin staff member saved for a list. Owned by the person, never shared. */`

**`packages/db/src/schema/zoho-sync-health.ts`**

- L6 · related · `* read by LAX Admin's Sync health tab. Constraints are in migration 0366.`

**`packages/db/src/seed/check/check-accounts.ts`**

- L29 · address · `...checkPerson(1, "client", "check-client@lax.bid", "Buyer"),`
- L34 · address · `...checkPerson(2, "newPerson", "check-new-person@lax.bid", "Newcomer"),`
- L42 · address · `...checkPerson(4, "devices", "check-devices@lax.bid", "Devices"),`
- L47 · address · `...checkPerson(3, "administrator", "check-admin@lax.bid", "Administrator"),`

**`packages/db/src/seed/demo/demo-full-works.ts`**

- L31 · address · `export const DIGITAL_WORK_URL = "https://test.lax.bid/demo/flow-field-no-7.jpg";`

**`packages/db/src/seed/demo/demo-images.ts`**

- L43 · address · `return new URL(source).hostname.endsWith("test.lax.bid") ? "CC0 (made for this demo)" : "CC0";`

**`packages/db/src/seed/demo/demo-topup-ids.ts`**

- L86 · address · `collector: client(1, "collector", "collector@lax.bid", "Charlotte", "Hayes"),`
- L87 · address · `northbankOwner: client(2, "northbankOwner", "northbank-owner@lax.bid", "Oliver", "Grant"),`
- L88 · address · `northbankBuyer: client(3, "northbankBuyer", "northbank-buyer@lax.bid", "Nadia", "Rahman"),`
- L89 · address · `rivalBidder: client(4, "rivalBidder", "bidder@lax.bid", "Thomas", "Avery"),`
- L91 · address · `heldBuyer: client(5, "heldBuyer", "held-buyer@lax.bid", "Priya", "Nair"),`
- L93 · address · `payBuyer: client(6, "payBuyer", "pay-buyer@lax.bid", "Marcus", "Ellery"),`
- L98 · address · `"staff-auction-mgr@lax.bid",`
- L103 · address · `clerk: staff(21, "clerk", "staff-clerk@lax.bid", "Kiran", "Shah", "saleroom_clerk"),`
- L104 · address · `cataloguer: staff(22, "cataloguer", "staff-catalogue@lax.bid", "Blair", "Chen", "cataloguer"),`
- L108 · address · `"platform-specialist@lax.bid",`
- L116 · address · `"staff-support@lax.bid",`
- L121 · address · `fulfilment: staff(25, "fulfilment", "staff-ops@lax.bid", "Dana", "Ortiz", "fulfilment"),`
- L122 · address · `compliance: staff(26, "compliance", "staff-compliance@lax.bid", "Laura", "Bennett", "compliance"),`
- L123 · address · `readOnly: staff(27, "readOnly", "staff-readonly@lax.bid", "Graham", "Holt", "read_only"),`
- L124 · related · `// LAX Admin staff (Shop and lax.art). Their LAX Admin roles are granted with 'staff:grant'.`
- L125 · address · `laxOperations: staff(40, "laxOperations", "lax-operations@lax.bid", "Ruth", "Adeyemi", null),`
- L126 · address · `laxEditor: staff(41, "laxEditor", "lax-editor@lax.bid", "Tom", "Hale", null),`
- L127 · address · `laxCatalogue: staff(42, "laxCatalogue", "lax-catalogue@lax.bid", "Ellie", "Shaw", null),`
- L128 · address · `laxFinance: staff(43, "laxFinance", "lax-finance@lax.bid", "Grace", "Lin", null),`
- L129 · address · `laxAccounts: staff(44, "laxAccounts", "lax-accounts@lax.bid", "Sam", "Morley", null),`
- L130 · address · `laxReadOnly: staff(45, "laxReadOnly", "lax-readonly@lax.bid", "Ben", "Carter", null),`
- L135 · address · `admin: "admin@lax.bid",`
- L136 · address · `galleryAdmin: "gallery-admin@lax.bid",`
- L137 · address · `galleryFinance: "gallery-finance@lax.bid",`
- L138 · address · `consignor: "consignor@lax.bid",`
- L139 · address · `viewer: "viewer@lax.bid",`

**`packages/db/src/seed/demo/demo-topup-seed.ts`**

- L8 · related · `*   staff sign-in per role and the LAX Admin staff sign-ins. Found by email; created only when`

**`packages/db/src/seed/dev/e2e-rollout-identities.ts`**

- L20 · address · `complete: "user1@lax.bid",`
- L21 · address · `unapproved: "gallery-finance@lax.bid",`
- L22 · address · `incomplete: "viewer@lax.bid",`
- L23 · address · `zeroLot: "apple-test@lax.bid",`
- L24 · address · `onboardingIncomplete: "onboarding-incomplete@lax.bid",`

**`packages/db/src/seed/dev/legacy-demo-emails.ts`**

- L7 · address · `admin: "admin@lax.bid",`
- L8 · address · `accountant: "accountant@lax.bid",`
- L9 · address · `staffAuctionMgr: "staff-auction-mgr@lax.bid",`
- L10 · address · `staffCatalogue: "staff-catalogue@lax.bid",`
- L11 · address · `platformSpecialist: "platform-specialist@lax.bid",`
- L12 · address · `staffOps: "staff-ops@lax.bid",`
- L13 · address · `staffContent: "staff-content@lax.bid",`
- L14 · address · `staffSupport: "staff-support@lax.bid",`
- L15 · address · `staffReadonly: "staff-readonly@lax.bid",`
- L16 · address · `staffAdvisor: "staff-advisor@lax.bid",`
- L17 · address · `staffOperations: "staff-operations@lax.bid",`
- L18 · address · `user1: "user1@lax.bid",`
- L19 · address · `user2: "user2@lax.bid",`
- L20 · address · `googleTest: "google-test@lax.bid",`
- L21 · address · `appleTest: "apple-test@lax.bid",`
- L22 · address · `galleryAdmin: "gallery-admin@lax.bid",`
- L23 · address · `galleryFinance: "gallery-finance@lax.bid",`
- L24 · address · `suspended: "suspended@lax.bid",`
- L25 · address · `unverified: "unverified@lax.bid",`
- L26 · address · `bounced: "bounced@lax.bid",`
- L27 · address · `kycPending: "kyc-pending@lax.bid",`
- L28 · address · `kycRejected: "kyc-rejected@lax.bid",`
- L29 · address · `estateOwner: "estate-owner@lax.bid",`
- L30 · address · `companyOwner: "company-owner@lax.bid",`
- L31 · address · `consignor: "consignor@lax.bid",`
- L32 · address · `buyerAgent: "buyer-agent@lax.bid",`
- L33 · address · `viewer: "viewer@lax.bid",`
- L34 · address · `specialist: "specialist@lax.bid",`
- L35 · address · `onboardingIncomplete: "onboarding-incomplete@lax.bid",`

**`packages/db/src/seed/dev/legacy-demo-seed.ts`**

- L1201 · address · `email: "google-test@lax.bid",`
- L1208 · address · `email: "apple-test@lax.bid",`
- L2747 · address · `email: "accountant@lax.bid",`
- L2786 · address · `email: "consignor@lax.bid",`
- L4696 · address · `statementUrl: "https://assets.lax.bid/seed/statements/payout-amber.pdf",`
- L5067 · address · `console.log("  │  admin@lax.bid               │  Eleanor Pereira     │  staff · administrator │");`
- L5068 · address · `console.log("  │  accountant@lax.bid          │  Erin Ledger         │  staff · finance │");`
- L5069 · address · `console.log("  │  staff-auction-mgr@lax.bid   │  Alex Mercer         │  staff · sales_manager │");`
- L5070 · address · `console.log("  │  staff-catalogue@lax.bid     │  Blair Chen          │  staff · cataloguer │");`
- L5071 · address · `console.log("  │  platform-specialist@lax.bid │  Cameron Webb        │  staff · specialist │");`
- L5072 · address · `console.log("  │  staff-ops@lax.bid           │  Dana Ortiz          │  staff · fulfilment │");`
- L5073 · address · `console.log("  │  staff-content@lax.bid       │  Elliot Rhodes       │  staff · read_only │");`
- L5075 · address · `"  │  staff-support@lax.bid       │  Fiona Nguyen        │  staff · client_services │",`
- L5077 · address · `console.log("  │  staff-readonly@lax.bid      │  Graham Holt         │  staff · read_only │");`
- L5079 · address · `"  │  staff-advisor@lax.bid       │  Hannah Price        │  staff · client_services │",`
- L5081 · address · `console.log("  │  staff-operations@lax.bid    │  Ian Brooks          │  staff · operations │");`
- L5083 · address · `"  │  user1@lax.bid               │  Robert Thorne       │  client, KYC ✓, demo owner_user_id │",`
- L5086 · address · `"  │  user2@lax.bid               │  Carolina Price      │  client, demo owner_user_id     │",`
- L5088 · address · `console.log("  │  google-test@lax.bid         │  Google Test         │  Google OAuth     │");`
- L5089 · address · `console.log("  │  apple-test@lax.bid          │  Apple Test          │  Apple OAuth      │");`
- L5090 · address · `console.log("  │  gallery-admin@lax.bid       │  Maya Okafor         │  Northbank admin  │");`
- L5091 · address · `console.log("  │  gallery-finance@lax.bid     │  Samir Patel         │  Northbank finance│");`
- L5093 · address · `console.log("  │  suspended@lax.bid           │  Isabelle Laurent    │  SUSPENDED        │");`
- L5094 · address · `console.log("  │  unverified@lax.bid          │  Felix Nakamura      │  email unverified │");`
- L5095 · address · `console.log("  │  bounced@lax.bid             │  Yara Siddiqui       │  email bounced    │");`
- L5096 · address · `console.log("  │  kyc-pending@lax.bid         │  Marcus Obi          │  KYC processing   │");`
- L5097 · address · `console.log("  │  kyc-rejected@lax.bid        │  Priya Mehta         │  KYC rejected     │");`
- L5098 · address · `console.log("  │  estate-owner@lax.bid        │  Victoria Harrington │  estate org owner │");`
- L5099 · address · `console.log("  │  company-owner@lax.bid       │  James Crowley       │  multi-org owner  │");`
- L5100 · address · `console.log("  │  consignor@lax.bid           │  Lena Fischer        │  consignor+staff  │");`
- L5101 · address · `console.log("  │  buyer-agent@lax.bid         │  Hassan Al-Rashid    │  buyer_agent role │");`
- L5102 · address · `console.log("  │  viewer@lax.bid              │  Sofia Petrov        │  viewer role      │");`
- L5103 · address · `console.log("  │  specialist@lax.bid          │  Dominic Ward        │  LAX specialist   │");`

**`packages/db/src/seed/dev/organisation-journeys-seed.ts`**

- L361 · address · `statementUrl: "https://assets.lax.bid/seed/statements/payout-northbank.pdf",`

**`packages/marketing-ui/src/marketing-sentence-case.css`**

- L2 · case · `components carry all-caps label utilities for LAX Bid; these products render the text as`

**`packages/persistence/src/interfaces/artwork-register-queue.ts`**

- L17 · related · `* The queues staff work through in LAX Admin: artworks that came in from Zoho and are not offered`

**`packages/persistence/src/interfaces/lax-admin-roles.repository.ts`**

- L4 · related · `* LAX Admin roles as Bid admin sees them. LAX Admin owns the assignments; Bid reads them from the`
- L9 · related · `/** One LAX Admin role a person holds or held, as the directory mirrors it. */`
- L17 · related · `/** The Bid request that gave it, once LAX Admin has applied it. */`
- L19 · related · `/** The Bid request that ended it, once LAX Admin has applied it. */`
- L23 · related · `/** A change Bid asked LAX Admin to make: one role given, or one taken away. */`
- L47 · related · `* People other than 'subjectId' who keep LAX Admin covered at 'now': Administrators in force`
- L49 · related · `* to lose the role. A removal counts as asked until LAX Admin has applied it or refused it. The`
- L53 · related · `/** People holding the LAX Admin Administrator role at 'now'. */`
- L56 · related · `* The person's role requests LAX Admin has not settled, newest first: not yet delivered to it,`
- L77 · related · `/** The removal would leave LAX Admin without an administrator; nothing was written. */`
- L85 · related · `/** Requests to LAX Admin, each written as one 'lax.staff_access.*' event. */`
- L96 · related · `/** A LAX Admin role whose end date passed and whose end Bid asked LAX Admin to record. */`
- L105 · related · `* The daily expiry of LAX Admin roles, serialised so a run, or two at once, asks for each end only`
- L109 · related · `/** Asks LAX Admin to record up to 'limit' ends that passed by 'now'; returns what was asked. */`

**`packages/persistence/src/interfaces/lax-auctions-subject.reader.ts`**

- L1 · related · `/** Whether a person is a live Bid client, as far as recording LAX Auctions use is concerned. */`

**`packages/persistence/src/interfaces/lax-auctions-use.repository.ts`**

- L15 · related · `/** Bid's record of a person's use of LAX Auctions. Keyed by the Identity subject id. */`
- L22 · related · `/** Records when the account was created during a LAX Auctions sign-in. Set once, never moves. */`

**`packages/persistence/src/interfaces/zoho-artwork-sync.ts`**

- L70 · related · `/** Reads the report for LAX Admin. Nothing here changes a pass. */`

**`packages/persistence/src/interfaces/zoho-catalogue-hold.ts`**

- L65 · related · `/** Who added registry entries: the backfill, or (PR 4) an Administrator in LAX Admin. */`

**`packages/persistence/src/interfaces/zoho-catalogue-sync.ts`**

- L270 · related · `/** Reads the passes for LAX Admin's Last check. Nothing here changes a pass. */`

**`packages/persistence/src/interfaces/zoho-listing.ts`**

- L115 · related · `/** The nightly listing pass keeps its result for LAX Admin's "Last check". */`
- L131 · related · `/** What LAX Admin reads about the listing sync. */`

**`packages/persistence/src/interfaces/zoho-sync-health.ts`**

- L41 · related · `/** What LAX Admin reads. Null before the worker has reported anything. */`

**`packages/persistence/src/repositories/accounting/drizzle-shop-accounting-facts.reader.ts`**

- L52 · case · `const UNNAMED_BUYER = "LAX Shop customer";`

**`packages/persistence/src/repositories/artwork-register/drizzle-zoho-listing.ts`**

- L437 · related · `/** The nightly listing pass's summaries, and what LAX Admin reads of them. */`

**`packages/persistence/src/repositories/artwork-register/drizzle-zoho-location.reader.ts`**

- L14 · related · `* read through the stock location store, so the mirror and LAX Admin cannot disagree on it.`

**`packages/persistence/src/repositories/drizzle-lax-admin-roles.repository.ts`**

- L64 · related · `/** Rows whose role this release knows; a role LAX Admin added later is not shown here. */`
- L77 · related · `* A request LAX Admin has not settled: it holds no inbox row yet, or its row is waiting or`
- L86 · related · `* LAX Admin roles from Bid's side: read from the directory LAX Admin keeps, and asked for with`

**`packages/persistence/src/repositories/zoho-sync-health/drizzle-zoho-sync-health.store.ts`**

- L13 · related · `/** The one health row: written by the worker, read by LAX Admin. */`

**`packages/staff-ui/package.json`**

- L7 · related · `"description": "The LAX staff design system: tokens, shell, tables, panels and forms shared by LAX Admin and Bid admin.",`

**`packages/staff-ui/src/theme.css`**

- L4 · related · `* One file, imported by LAX Admin (apps/shop-admin) and Bid admin (apps/web), so both staff tools`
- L16 · related · `*   - Neutral by default. A product accent (navy for Bid, none yet for LAX Admin) marks identity`
- L150 · related · `primitives the app imports. LAX Admin has no accent: it stays ink. The shell sets`
- L159 · related · `Bid admin and LAX Admin, in light and dark, instead of Bid's public palette in one and a`
- L162 · related · `has no colours of its own under these names (LAX Admin) still gets the utilities, and each`
- L165 · related · `- '[data-staff-ui]' (the shell, every portalled kit layer, and LAX Admin's whole page) sets the`
- L166 · related · `same aliases, so they win over a public palette wherever staff work. In LAX Admin that is`

**`scripts/check-admin-capability-drift.mjs`**

- L6 · related · `* LAX Admin (shop-admin and shop-api) follows the same rule for the client scope: the nav and`

**`scripts/check-brand-name.mjs`**

- L50 · domain-name · `console.error('Write "LAX Bid", not "LAX[.]BID", in copy:\n  ${violations.join("\n  ")}');`
- L50 · case · `console.error('Write "LAX Bid", not "LAX[.]BID", in copy:\n  ${violations.join("\n  ")}');`

**`scripts/check-client-boundary.mjs`**

- L7 · related · `* LAX Admin's Overview broke this way twice (#685, then the LAX barrel after it).`

**`scripts/check-layers.mjs`**

- L873 · case · `console.error("LAX Account app boundary violations detected:\n");`

**`scripts/check-staff-legacy-shell.mjs`**

- L7 · related · `*   '@auction/ui' import in LAX Admin (apps/shop-admin): admin screens are built on`

**`scripts/check-staff-list-template.mjs`**

- L3 · related · `* Staff list template guardrail: every list page in Bid admin and LAX Admin is built on the staff`

**`scripts/check-ui-guardrails.mjs`**

- L8 · related · `* apps/shop-admin (LAX Admin) is staff-only but follows the model too: no raw controls, no direct`
- L123 · domain-name · `violations.push('${rel}: type="file" — lax.art has no upload surfaces');`

**`scripts/ci/build-expected-releases.mjs`**

- L4 · address · `const TEST_SHOP_URL = "https://test-shop.lax.bid/health/ready";`
- L5 · address · `const TEST_SHOP_ADMIN_URL = "https://test-shop-admin.lax.bid/health/ready";`
- L13 · address · `"https://test-api.lax.bid/health/ready": "api",`
- L14 · address · `"https://test.lax.bid/api/health/ready": "web",`
- L15 · address · `"https://test-auth.lax.bid/health/ready": "auth",`
- L18 · address · `"https://test-account.lax.bid/health/ready": "account",`
- L19 · address · `"https://test-art.lax.bid/health/ready": "art",`
- L22 · address · `"https://api.lax.bid/health/ready": "api",`
- L23 · address · `"https://lax.bid/api/health/ready": "web",`
- L24 · address · `"https://auth.lax.bid/health/ready": "auth",`
- L25 · address · `"https://account.lax.bid/health/ready": "account",`

**`scripts/ci/e2e-sign-out.mjs`**

- L22 · related · `/** Where the Bid, Account and LAX Admin apps accept a sign-out request. */`
- L26 · related · `* Where the browser goes to end the sign-in service's session. Bid and LAX Admin answer a`

**`scripts/ci/home-lighthouse/fixtures.mjs`**

- L6 · address · `* 'next.config.ts' 'remotePatterns'. 'test.lax.bid' under '/demo/**' is one of them, so the job`
- L21 · address · `export const FIXTURE_HOSTNAME = "test.lax.bid";`

**`scripts/ci/provision-identity-acceptance-users.mjs`**

- L104 · address · `const authBase = (process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid").replace(/\/+$/, "");`

**`scripts/ci/provision-shop-admin-staff-identity.mjs`**

- L443 · address · `const authBase = (process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid").replace(/\/+$/, "");`

**`scripts/ci/run-identity-acceptance-preflight.mjs`**

- L193 · address · `SHOP_OIDC_TEST_EMAIL: "admin@lax.bid",`
- L197 · address · `REFRESH_TEST_EMAIL: "admin@lax.bid",`

**`scripts/ci/seed-identity-acceptance-fixtures.mjs`**

- L28 · address · `and lower(u.email) = 'admin@lax.bid'`
- L33 · address · `throw new Error("Expected lax-shop-web client and admin@lax.bid user in seeded database");`

**`scripts/ci/staging-deploy-smoke.mjs`**

- L54 · case · `throw new Error('LAX Account login did not redirect (status=${response.status})');`
- L58 · address · `target.origin !== "https://test-auth.lax.bid" ||`
- L61 · address · `target.searchParams.get("redirect_uri") !== "https://test-account.lax.bid/api/auth/callback" ||`
- L64 · case · `throw new Error('LAX Account login redirected to an unexpected authorize URL: ${location}');`
- L73 · address · `url.includes("test-shop.lax.bid") ||`
- L74 · address · `url.includes("test-shop-admin.lax.bid") ||`
- L75 · address · `url.includes("test-art.lax.bid")`
- L126 · address · `await waitForReady("https://test-api.lax.bid/health/ready", sha, fetchImpl);`
- L129 · address · `await waitForReady("https://test.lax.bid/api/health/ready", sha, fetchImpl);`
- L132 · address · `await waitForReady("https://test-shop.lax.bid/health/ready", sha, fetchImpl);`
- L135 · address · `await waitForReady("https://test-shop-admin.lax.bid/health/ready", sha, fetchImpl);`
- L138 · address · `await waitForReady("https://test-auth.lax.bid/health/ready", sha, fetchImpl);`
- L141 · address · `await waitForReady("https://test-account.lax.bid/health/ready", sha, fetchImpl);`
- L144 · address · `await waitForReady("https://test-art.lax.bid/health/ready", sha, fetchImpl);`
- L147 · address · `const response = await fetchImpl("https://test-account.lax.bid/api/auth/login", {`
- L156 · address · `"https://test-auth.lax.bid/.well-known/openid-configuration",`
- L182 · address · `"https://test-shop.lax.bid/webhooks/stripe",`

**`scripts/ci/verify-backchannel-logout-live.mjs`**

- L9 · address · `["lax-bid-web", "https://test.lax.bid/api/auth/backchannel-logout"],`
- L10 · address · `["lax-shop-web", "https://test-shop.lax.bid/api/auth/backchannel-logout"],`
- L11 · address · `["lax-account-web", "https://test-account.lax.bid/api/auth/backchannel-logout"],`
- L12 · address · `["lax-art-web", "https://test-art.lax.bid/api/auth/backchannel-logout"],`

**`scripts/ci/verify-bid-web-bff-roundtrip.mjs`**

- L18 · address · `"https://test.lax.bid",`
- L19 · address · `...(authBase === "https://auth.lax.bid" ? ["https://lax.bid"] : []),`
- L24 · address · `"https://test-auth.lax.bid",`

**`scripts/ci/verify-bid-web-health-ready.mjs`**

- L5 · address · `const webOrigin = (process.env.WEB_ORIGIN ?? "https://test.lax.bid").replace(/\/+$/, "");`

**`scripts/ci/verify-client-copy.mjs`**

- L58 · case · `instead: "LAX Bid, or the page's name",`

**`scripts/ci/verify-cloudflare-zone-access.mjs`**

- L5 · domain-name · `const zones = ["lax.bid"];`

**`scripts/ci/verify-identity-auth-metrics-live.mjs`**

- L4 · address · `const authBase = (process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid").replace(/\/+$/, "");`

**`scripts/ci/verify-identity-machine-live.mjs`**

- L4 · address · `const authBase = (process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid").replace(/\/+$/, "");`

**`scripts/ci/verify-identity-ssf-live.mjs`**

- L5 · address · `const authBase = (process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid").replace(/\/?$/, "");`
- L48 · address · `if (receiverClientId === "lax-shop-web") return "https://test-shop.lax.bid/api/ssf/events";`
- L49 · address · `return "https://test-api.lax.bid/ssf/events";`

**`scripts/ci/verify-readiness-contract.mjs`**

- L56 · address · `if (url.includes("test-shop.lax.bid") || url.includes("test-shop-admin.lax.bid")) {`

**`scripts/ci/verify-refresh-reuse.mjs`**

- L172 · address · `const resourceExchange = await tokenExchange("https://shop.lax.art/api", "shop.read");`
- L188 · address · `const wrongAudience = await tokenExchange("https://api.lax.bid", "shop.read");`
- L190 · address · `const wrongScope = await tokenExchange("https://shop.lax.art/api", "bid.read");`

**`scripts/ci/verify-shop-admin-oidc-preflight.mjs`**

- L6 · address · `const shopAdminUrl = (process.env.SHOP_ADMIN_URL ?? "https://test-shop-admin.lax.bid").replace(`
- L10 · address · `const authBaseUrl = (process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid").replace(/\/+$/, "");`

**`scripts/ci/verify-shop-oidc-roundtrip.mjs`**

- L29 · address · `const STAGING_SHOP_ORIGIN = "https://test-shop.lax.bid";`
- L30 · address · `const STAGING_ACCOUNT_ORIGIN = "https://test-account.lax.bid";`
- L31 · address · `const STAGING_ART_ORIGIN = "https://test-art.lax.bid";`
- L44 · address · `const shopBase = authBase.includes("test-auth.lax.bid") ? STAGING_SHOP_ORIGIN : configuredShopBase;`
- L45 · address · `const storefrontBase = authBase.includes("test-auth.lax.bid")`
- L49 · address · `const accountBase = authBase.includes("test-auth.lax.bid")`
- L53 · address · `const artBase = authBase.includes("test-auth.lax.bid") ? STAGING_ART_ORIGIN : null;`
- L74 · address · `"https://test-auth.lax.bid",`
- L166 · domain-name · `throw new Error('lax.art login did not start OIDC (${login.status})');`
- L172 · domain-name · `"lax.art login authorize",`
- L192 · domain-name · `"lax.art OIDC callback",`
- L201 · domain-name · `throw new Error('lax.art callback failed (${callback.status})');`
- L206 · domain-name · `throw new Error('lax.art authenticated profile check failed (${me.status})');`

**`scripts/local/README.md`**

- L33 · address · `**Tips:** Set 'SHOP_FAKE_CHECKOUT_ENABLED=true' before start to skip real Stripe. Dev buyer: 'user1@lax.bid' with the local seed password ('LOCAL_SEED_PASSWORD'`
- L35 · related · `## LAX Admin (staff) locally`
- L37 · related · `LAX Admin ('apps/shop-admin') signs in through the local identity service and calls shop-api's '/admin/v1'.`
- L52 · address · `| shop_admin | 'admin@lax.bid' | everything |`
- L53 · address · `| catalogue_editor | 'staff-catalogue@lax.bid' | Artists, Artworks, Editorial |`
- L54 · address · `| operations | 'staff-operations@lax.bid' | Production, Fulfilment |`
- L55 · address · `| finance | 'accountant@lax.bid' | Overview, Orders, Payouts, Disputes, Audit log |`
- L56 · address · `| account_manager | 'staff-advisor@lax.bid' | Clients, Limit requests |`
- L57 · address · `| broker | 'gallery-admin@lax.bid' | Clients (assigned only); there is no dedicated broker dev account |`

**`scripts/staff-legacy-ui-rule.mjs`**

- L5 · related · `* - LAX Admin: every source file, for any '@auction/ui' import (the package root and its`
- L19 · related · `message: "imports @auction/ui — build LAX Admin screens with @auction/staff-ui",`

## A8. Tests and e2e (3955 occurrences, by file)

| File | Copy assertions that change | Addresses and identifiers that stay | Related names |
|---|---:|---:|---:|
| `apps/account/e2e/account-auth-home.spec.ts` | 3 | 0 | 0 |
| `apps/account/e2e/account-empty-state.spec.ts` | 2 | 0 | 0 |
| `apps/account/e2e/account-money.spec.ts` | 3 | 0 | 0 |
| `apps/account/src/app/account/selling/sales/statement.csv/route.test.ts` | 1 | 0 | 0 |
| `apps/account/src/app/api/auth/logout/route.test.ts` | 1 | 0 | 0 |
| `apps/account/src/app/api/auth/step-up-complete/route.test.ts` | 2 | 0 | 0 |
| `apps/account/src/app/global-error.test.tsx` | 3 | 0 | 0 |
| `apps/account/src/app/not-found.test.ts` | 1 | 0 | 0 |
| `apps/account/src/components/account-overview-header.test.tsx` | 2 | 0 | 0 |
| `apps/account/src/components/account-states.test.tsx` | 4 | 5 | 0 |
| `apps/account/src/components/alert-preferences.client.test.tsx` | 8 | 0 | 0 |
| `apps/account/src/components/data-export-panel.test.tsx` | 8 | 2 | 0 |
| `apps/account/src/components/delete-account-section.test.tsx` | 13 | 0 | 0 |
| `apps/account/src/components/filter-toolbar.test.tsx` | 11 | 0 | 0 |
| `apps/account/src/components/home-cards.test.tsx` | 9 | 4 | 0 |
| `apps/account/src/components/personal-name-form.test.tsx` | 3 | 0 | 0 |
| `apps/account/src/components/portfolio-holdings.test.tsx` | 2 | 4 | 0 |
| `apps/account/src/components/portfolio-money.test.tsx` | 14 | 4 | 0 |
| `apps/account/src/components/portfolio-states.test.tsx` | 8 | 10 | 0 |
| `apps/account/src/components/portfolio-work-detail.test.tsx` | 2 | 5 | 0 |
| `apps/account/src/components/product-cards.test.tsx` | 7 | 4 | 0 |
| `apps/account/src/components/product-name.test.tsx` | 10 | 0 | 0 |
| `apps/account/src/components/security-checkup-card.test.tsx` | 0 | 2 | 0 |
| `apps/account/src/components/selling/selling-application.test.tsx` | 0 | 2 | 0 |
| `apps/account/src/components/selling/selling-editions.test.tsx` | 2 | 0 | 0 |
| `apps/account/src/components/shell/account-bottom-tabs.test.ts` | 0 | 6 | 0 |
| `apps/account/src/components/shell/account-frame.test.tsx` | 12 | 16 | 0 |
| `apps/account/src/components/shell/account-menu-sheet.test.tsx` | 1 | 9 | 0 |
| `apps/account/src/components/sign-in-method-flash.client.test.tsx` | 1 | 0 | 0 |
| `apps/account/src/components/sign-in-split.test.tsx` | 1 | 8 | 0 |
| `apps/account/src/components/signed-in-devices-list.client.test.tsx` | 1 | 0 | 0 |
| `apps/account/src/components/signed-in-devices-section.test.tsx` | 4 | 0 | 0 |
| `apps/account/src/lib/media-origins.test.ts` | 0 | 12 | 0 |
| `apps/account/src/lib/security-headers.test.ts` | 0 | 2 | 0 |
| `apps/account/src/lib/session-cookie.test.ts` | 0 | 1 | 0 |
| `apps/account/src/server/application/complete-account-login.test.ts` | 0 | 1 | 0 |
| `apps/account/src/server/application/discard-replaced-session.test.ts` | 1 | 0 | 0 |
| `apps/account/src/server/domain/account-alerts.vm.test.ts` | 10 | 0 | 0 |
| `apps/account/src/server/domain/account-backup-codes.vm.test.ts` | 1 | 0 | 0 |
| `apps/account/src/server/domain/account-deletion.vm.test.ts` | 7 | 0 | 0 |
| `apps/account/src/server/domain/account-footer.vm.test.ts` | 4 | 13 | 0 |
| `apps/account/src/server/domain/account-nav.vm.test.ts` | 7 | 10 | 0 |
| `apps/account/src/server/domain/account-organisations-link.test.ts` | 0 | 2 | 0 |
| `apps/account/src/server/domain/account-products.vm.test.ts` | 6 | 7 | 0 |
| `apps/account/src/server/domain/account-profile.vm.test.ts` | 0 | 3 | 0 |
| `apps/account/src/server/domain/account-security-checkup.vm.test.ts` | 0 | 4 | 0 |
| `apps/account/src/server/domain/account-sessions.vm.test.ts` | 10 | 0 | 0 |
| `apps/account/src/server/domain/account-settings.vm.test.ts` | 5 | 7 | 0 |
| `apps/account/src/server/domain/account-sign-in-methods.vm.test.ts` | 2 | 0 | 0 |
| `apps/account/src/server/domain/account-view-models.test.ts` | 3 | 15 | 0 |
| `apps/account/src/server/domain/data-export.vm.test.ts` | 6 | 0 | 0 |
| `apps/account/src/server/domain/home-needs-you.vm.test.ts` | 5 | 3 | 0 |
| `apps/account/src/server/domain/origin-product.test.ts` | 3 | 12 | 0 |
| `apps/account/src/server/domain/portfolio-attention.vm.test.ts` | 1 | 7 | 0 |
| `apps/account/src/server/domain/portfolio-composition.test.ts` | 7 | 0 | 0 |
| `apps/account/src/server/domain/portfolio-fixtures.test-util.ts` | 1 | 1 | 0 |
| `apps/account/src/server/domain/portfolio-work-detail.vm.test.ts` | 0 | 9 | 0 |
| `apps/account/src/server/domain/product-summary.vm.test.ts` | 2 | 0 | 0 |
| `apps/account/src/server/domain/safe-deep-link.test.ts` | 0 | 4 | 0 |
| `apps/account/src/server/domain/selling/selling-application.vm.test.ts` | 3 | 0 | 0 |
| `apps/account/src/server/domain/selling/selling-sales.vm.test.ts` | 4 | 0 | 0 |
| `apps/account/src/server/domain/works-by-product.vm.test.ts` | 6 | 0 | 0 |
| `apps/account/src/server/infrastructure/exchange-resource-token-provider.test.ts` | 0 | 4 | 0 |
| `apps/api/src/app.cors.test.ts` | 0 | 1 | 0 |
| `apps/api/src/container/create-auth.test.ts` | 0 | 3 | 0 |
| `apps/api/src/env.test.ts` | 0 | 4 | 0 |
| `apps/api/src/infrastructure/email-notification.channel.test.ts` | 0 | 16 | 0 |
| `apps/api/src/infrastructure/jwt-authenticator.conformance.test.ts` | 0 | 1 | 0 |
| `apps/api/src/infrastructure/jwt-authenticator.test.ts` | 0 | 10 | 0 |
| `apps/api/src/infrastructure/payment-invoice-email.test.ts` | 0 | 3 | 0 |
| `apps/api/src/infrastructure/staff-role-change.notifier.test.ts` | 0 | 2 | 5 |
| `apps/api/src/infrastructure/staff-role-expiry.notifier.test.ts` | 0 | 2 | 0 |
| `apps/api/src/infrastructure/transactional-mailer.test.ts` | 0 | 6 | 0 |
| `apps/api/src/lib/onsite-event-check-in-token.test.ts` | 0 | 1 | 0 |
| `apps/api/src/lib/onsite-event-pass-email.test.ts` | 0 | 2 | 0 |
| `apps/api/src/lib/org-lifecycle-notifications.test.ts` | 0 | 6 | 0 |
| `apps/api/src/lib/org-module-enabled.test.ts` | 0 | 5 | 0 |
| `apps/api/src/lib/veriff/veriff-session-payload.test.ts` | 0 | 1 | 0 |
| `apps/api/src/lib/verify-email-callback-url.test.ts` | 0 | 2 | 0 |
| `apps/api/src/middleware/verify-origin.test.ts` | 0 | 2 | 0 |
| `apps/api/src/routes/admin-my-staff-tools.routes.test.ts` | 0 | 0 | 2 |
| `apps/api/src/routes/admin-onsite-events.routes.test.ts` | 0 | 2 | 0 |
| `apps/api/src/routes/admin-staff-access.routes.test.ts` | 0 | 0 | 1 |
| `apps/api/src/routes/admin-staff-roles.routes.test.ts` | 0 | 0 | 4 |
| `apps/api/src/routes/admin/atg.routes.test.ts` | 0 | 1 | 0 |
| `apps/api/src/routes/admin/marketing-enquiries.routes.test.ts` | 3 | 0 | 0 |
| `apps/api/src/routes/admin/private-sale-deals.routes.test.ts` | 2 | 0 | 0 |
| `apps/api/src/routes/admin/staff-email-change.routes.test.ts` | 0 | 0 | 1 |
| `apps/api/src/routes/admin/two-factor-reset.routes.test.ts` | 0 | 0 | 1 |
| `apps/api/src/routes/admin/users.routes.test.ts` | 0 | 0 | 1 |
| `apps/api/src/routes/alerts.routes.test.ts` | 1 | 0 | 0 |
| `apps/api/src/routes/email.test.ts` | 0 | 2 | 0 |
| `apps/api/src/routes/internal-identity-lax-auctions-sign-in.routes.test.ts` | 0 | 0 | 1 |
| `apps/api/src/routes/internal-inventory.routes.test.ts` | 0 | 0 | 2 |
| `apps/api/src/routes/onsite-events.routes.test.ts` | 0 | 5 | 0 |
| `apps/api/src/routes/organisation-buying.routes.test.ts` | 0 | 2 | 0 |
| `apps/api/src/routes/ssf-events.test.ts` | 0 | 2 | 0 |
| `apps/api/src/routes/users.lax-portfolio.routes.test.ts` | 0 | 2 | 0 |
| `apps/api/src/routes/users.profile.test.ts` | 1 | 0 | 0 |
| `apps/api/src/services/account-onboarding.service.test.ts` | 0 | 3 | 0 |
| `apps/api/src/services/admin-user.service.moderation.test.ts` | 0 | 0 | 2 |
| `apps/api/src/services/admin-user.service.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/admin/admin-staff-email-change.service.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/admin/admin-two-factor-reset.service.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/admin/admin-work-items.service.test.ts` | 1 | 0 | 0 |
| `apps/api/src/services/admin/atg-admin.service.test.ts` | 3 | 0 | 0 |
| `apps/api/src/services/admin/staff-access-admin.service.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/admin/staff-target.integration.test.ts` | 0 | 0 | 6 |
| `apps/api/src/services/collection-visits/collection-visit.service.test.ts` | 0 | 1 | 0 |
| `apps/api/src/services/inventory/auction-draft-lot.service.test.ts` | 3 | 0 | 0 |
| `apps/api/src/services/inventory/return-lot-to-lax-art.service.test.ts` | 12 | 0 | 3 |
| `apps/api/src/services/invitation.service.test.ts` | 0 | 0 | 2 |
| `apps/api/src/services/kyc/kyc-notice-queue.integration.test.ts` | 0 | 1 | 0 |
| `apps/api/src/services/kyc/kyc-notice-queue.test.ts` | 0 | 3 | 0 |
| `apps/api/src/services/kyc/kyc-return-url.test.ts` | 0 | 7 | 0 |
| `apps/api/src/services/kyc/kyc-user-feedback.test.ts` | 0 | 4 | 0 |
| `apps/api/src/services/kyc/veriff-kyc.service.test.ts` | 0 | 1 | 0 |
| `apps/api/src/services/lax-portfolio/bid-portfolio-money.contract.test.ts` | 0 | 1 | 0 |
| `apps/api/src/services/lax-portfolio/bid-portfolio-still-to-send.test.ts` | 0 | 1 | 0 |
| `apps/api/src/services/lax-portfolio/bid-portfolio.adapter.test.ts` | 1 | 9 | 0 |
| `apps/api/src/services/lax-portfolio/lax-portfolio-http-application.service.test.ts` | 0 | 1 | 0 |
| `apps/api/src/services/marketing-enquiry/enquiry-acknowledgement.test.ts` | 0 | 6 | 0 |
| `apps/api/src/services/offer-lock-lot-lifecycle-recording.service.test.ts` | 3 | 0 | 0 |
| `apps/api/src/services/onsite-event-admin.service.test.ts` | 0 | 4 | 0 |
| `apps/api/src/services/onsite-event-notifier.test.ts` | 0 | 6 | 0 |
| `apps/api/src/services/onsite-event-pass.service.test.ts` | 0 | 7 | 0 |
| `apps/api/src/services/onsite-event-public-rsvp.service.test.ts` | 0 | 4 | 0 |
| `apps/api/src/services/onsite-event-staff-check-in.service.test.ts` | 0 | 3 | 0 |
| `apps/api/src/services/organisation-buying/organisation-buying.services.test.ts` | 0 | 5 | 0 |
| `apps/api/src/services/organisation-security/two-step-reminder.service.test.ts` | 0 | 2 | 0 |
| `apps/api/src/services/private-sale-deal/deal-artwork-search.service.test.ts` | 5 | 0 | 0 |
| `apps/api/src/services/private-sale-deal/deal-desk.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/private-sale-deal/deal-lock-links.test.ts` | 1 | 0 | 2 |
| `apps/api/src/services/private-sale-deal/deal-register-lock.integration.test.ts` | 2 | 0 | 0 |
| `apps/api/src/services/private-sale-deal/deal-register-lock.test.ts` | 3 | 0 | 0 |
| `apps/api/src/services/private-sale-deal/deal-reminder.email.test.ts` | 0 | 3 | 0 |
| `apps/api/src/services/private-sale-deal/enquiry-conversion.service.test.ts` | 3 | 0 | 0 |
| `apps/api/src/services/purchase-problems/purchase-problem-notices.test.ts` | 0 | 4 | 0 |
| `apps/api/src/services/sale-results-summary.service.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/sale-selling-platform.test.ts` | 0 | 1 | 1 |
| `apps/api/src/services/sale.service.test.ts` | 1 | 0 | 0 |
| `apps/api/src/services/staff/lax-admin-role-expiry.service.test.ts` | 0 | 0 | 1 |
| `apps/api/src/services/staff/lax-admin-roles.service.test.ts` | 0 | 0 | 3 |
| `apps/api/src/services/staff/staff-roles-admin.service.test.ts` | 0 | 0 | 2 |
| `apps/api/src/services/stripe/connect/connect-link.service.test.ts` | 0 | 2 | 0 |
| `apps/api/src/subject-export/categories/bidder-profile.category.integration.test.ts` | 0 | 0 | 2 |
| `apps/api/src/subject-export/categories/bidder-profile.category.test.ts` | 0 | 0 | 1 |
| `apps/api/src/test/webhook-duplicate-delivery/webhook-duplicate-delivery.integration.test.ts` | 0 | 1 | 0 |
| `apps/api/src/testing/create-test-user-route-services.ts` | 0 | 1 | 0 |
| `apps/art/e2e/art-a11y.spec.ts` | 1 | 0 | 0 |
| `apps/art/e2e/art-chrome.spec.ts` | 1 | 0 | 0 |
| `apps/art/e2e/art-discovery.spec.ts` | 1 | 0 | 0 |
| `apps/art/e2e/art-journeys.spec.ts` | 4 | 0 | 0 |
| `apps/art/e2e/art-viewport-audit.spec.ts` | 1 | 0 | 0 |
| `apps/art/e2e/home-prerendered.spec.ts` | 3 | 0 | 0 |
| `apps/art/e2e/viewer-chrome-stable.spec.ts` | 1 | 0 | 0 |
| `apps/art/e2e/work-card-link.spec.ts` | 1 | 0 | 0 |
| `apps/art/src/app/alerts/unsubscribe/route.test.ts` | 1 | 3 | 0 |
| `apps/art/src/app/error.test.tsx` | 1 | 0 | 0 |
| `apps/art/src/app/field-border-contrast.test.ts` | 1 | 0 | 0 |
| `apps/art/src/app/global-error.test.tsx` | 4 | 0 | 0 |
| `apps/art/src/app/home-hero-motion.test.ts` | 2 | 0 | 0 |
| `apps/art/src/app/not-found.test.ts` | 1 | 0 | 0 |
| `apps/art/src/components/art-empty-states.test.tsx` | 1 | 0 | 0 |
| `apps/art/src/components/editorial/art-editorial-link.test.ts` | 0 | 2 | 0 |
| `apps/art/src/components/favorites/art-artist-follow-control.client.test.tsx` | 2 | 0 | 0 |
| `apps/art/src/components/header/art-header.test.tsx` | 2 | 1 | 0 |
| `apps/art/src/components/primary-actions.csw24.test.tsx` | 3 | 0 | 0 |
| `apps/art/src/env.server.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/account/account-nav.vm.test.ts` | 3 | 0 | 0 |
| `apps/art/src/lib/account/account-page.composer.test.ts` | 4 | 0 | 0 |
| `apps/art/src/lib/account/account-profile.vm.test.ts` | 2 | 0 | 0 |
| `apps/art/src/lib/alerts/art-email-alerts.server.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/artist-application/artist-application.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/artist/artist-page.composer.test.ts` | 7 | 0 | 0 |
| `apps/art/src/lib/artwork/artwork-detail-page.composer.test.ts` | 6 | 0 | 0 |
| `apps/art/src/lib/artwork/artwork-detail.vm.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/catalogue/artwork-catalogue-params.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/catalogue/artworks-page.composer.test.ts` | 3 | 0 | 0 |
| `apps/art/src/lib/ecosystem/product-directory.server.test.ts` | 5 | 4 | 0 |
| `apps/art/src/lib/editorial/art-hub-page.composer.test.ts` | 2 | 1 | 0 |
| `apps/art/src/lib/editorial/editorial-pages.composer.test.ts` | 3 | 0 | 0 |
| `apps/art/src/lib/editorial/how-to-sell.vm.test.ts` | 4 | 0 | 0 |
| `apps/art/src/lib/home/art-home-stories.vm.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/home/home-page.composer.test.ts` | 6 | 0 | 0 |
| `apps/art/src/lib/layout/art-account-nav.vm.test.ts` | 2 | 0 | 0 |
| `apps/art/src/lib/layout/art-bottom-tabs.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/layout/art-chrome-clearance.test.ts` | 2 | 0 | 0 |
| `apps/art/src/lib/layout/art-footer.vm.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/layout/art-help-links.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/layout/art-nav.vm.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/legal/art-policy-publication.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/media/catalogue-image.server.test.ts` | 1 | 3 | 0 |
| `apps/art/src/lib/product-doors/art-product-doors.vm.test.ts` | 6 | 0 | 0 |
| `apps/art/src/lib/routing/retired-art-routes.test.ts` | 4 | 6 | 0 |
| `apps/art/src/lib/seo/art-seo-gates.test.ts` | 0 | 2 | 0 |
| `apps/art/src/lib/seo/art-structured-data.test.ts` | 1 | 0 | 0 |
| `apps/art/src/lib/seo/legacy-redirects.test.ts` | 1 | 2 | 0 |
| `apps/art/src/lib/seo/seo-metadata.test.ts` | 4 | 0 | 0 |
| `apps/art/src/lib/seo/thelax-art-redirects.test.ts` | 4 | 12 | 0 |
| `apps/auth/src/container/create-auth-app.test.ts` | 5 | 1 | 0 |
| `apps/auth/src/container/forced-two-step-enrolment.integration.test.ts` | 1 | 1 | 0 |
| `apps/auth/src/container/hosted-confirm-its-you.better-auth.test.ts` | 1 | 4 | 0 |
| `apps/auth/src/container/mount-hosted-auth-pages.test.ts` | 2 | 16 | 2 |
| `apps/auth/src/container/mount-white-label-sign-in.test.ts` | 0 | 4 | 0 |
| `apps/auth/src/container/rp-initiated-logout.better-auth.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/container/session-takeover.integration.test.ts` | 2 | 0 | 0 |
| `apps/auth/src/container/two-factor-policy-every-code.better-auth.test.ts` | 0 | 1 | 1 |
| `apps/auth/src/env.test.ts` | 0 | 23 | 0 |
| `apps/auth/src/infrastructure/create-identity-jwt-signer.test.ts` | 0 | 5 | 0 |
| `apps/auth/src/infrastructure/delivery-origin-overrides.test.ts` | 1 | 33 | 0 |
| `apps/auth/src/infrastructure/drizzle-consent-store.integration.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/infrastructure/drizzle-identity-lifecycle-repository.integration.test.ts` | 0 | 2 | 0 |
| `apps/auth/src/infrastructure/drizzle-identity-operations.integration.test.ts` | 0 | 9 | 0 |
| `apps/auth/src/infrastructure/drizzle-identity-time-zone.integration.test.ts` | 0 | 2 | 0 |
| `apps/auth/src/infrastructure/drizzle-legal-acceptance.integration.test.ts` | 1 | 1 | 0 |
| `apps/auth/src/infrastructure/drizzle-legal-acceptance.recorder.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/infrastructure/drizzle-oauth-token-store.integration.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/infrastructure/drizzle-refresh-token-family-repository.integration.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/infrastructure/drizzle-security-notices.integration.test.ts` | 0 | 4 | 0 |
| `apps/auth/src/infrastructure/drizzle-sign-in-method-unlink.integration.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/infrastructure/oidc-live-identity-session.integration.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/infrastructure/reset-account-passwords.integration.test.ts` | 0 | 3 | 0 |
| `apps/auth/src/infrastructure/subject-export/categories/exclusions.contract.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/infrastructure/subject-export/categories/mappers.test.ts` | 2 | 0 | 0 |
| `apps/auth/src/infrastructure/subject-export/categories/sign-in-and-security.integration.test.ts` | 3 | 0 | 0 |
| `apps/auth/src/infrastructure/token-exchange-adapters.test.ts` | 0 | 4 | 0 |
| `apps/auth/src/infrastructure/token-exchange-session-liveness.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/infrastructure/two-factor-authorize-gate.middleware.test.ts` | 4 | 0 | 0 |
| `apps/auth/src/infrastructure/user-creation-records-adapter.test.ts` | 0 | 0 | 1 |
| `apps/auth/src/infrastructure/user-lax-auctions-joined.integration.test.ts` | 0 | 0 | 2 |
| `apps/auth/src/infrastructure/white-label-sign-in.adapters.test.ts` | 0 | 2 | 0 |
| `apps/auth/src/lax-account-origin.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/middleware/auth-rate-limit.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/middleware/auth-route-cors.test.ts` | 0 | 6 | 0 |
| `apps/auth/src/middleware/security-headers.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/middleware/server-client-rate-limit.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-addresses.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-backup-codes.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-contact.routes.test.ts` | 2 | 0 | 0 |
| `apps/auth/src/routes/account-data-exports.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-deletion.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-identity.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-password.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-security-facts.routes.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/routes/account-sign-in-methods.routes.test.ts` | 3 | 0 | 0 |
| `apps/auth/src/routes/ssf.routes.test.ts` | 0 | 2 | 0 |
| `apps/auth/src/routes/token-exchange.routes.test.ts` | 0 | 3 | 0 |
| `apps/auth/src/routes/white-label-sign-in.routes.test.ts` | 0 | 4 | 0 |
| `apps/auth/src/services/account-action.service.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/services/device-product-names.test.ts` | 3 | 0 | 0 |
| `apps/auth/src/services/durable-credential-email.test.ts` | 0 | 1 | 0 |
| `apps/auth/src/services/identity-operations.service.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/services/oauth-token-management.service.test.ts` | 0 | 2 | 0 |
| `apps/auth/src/services/oidc-session-coordinator.test.ts` | 0 | 11 | 0 |
| `apps/auth/src/services/security-notice.service.test.ts` | 2 | 4 | 0 |
| `apps/auth/src/services/staff-email-change.service.test.ts` | 1 | 0 | 0 |
| `apps/auth/src/services/subject-export.service.test.ts` | 3 | 0 | 0 |
| `apps/auth/src/services/token-exchange.service.test.ts` | 3 | 23 | 1 |
| `apps/auth/src/services/white-label-sign-in/white-label-sign-in.config.test.ts` | 0 | 3 | 0 |
| `apps/auth/src/services/white-label-sign-in/white-label-sign-in.env.test.ts` | 0 | 9 | 0 |
| `apps/auth/src/services/white-label-sign-in/white-label-sign-in.link-contract.test.ts` | 0 | 5 | 0 |
| `apps/auth/src/services/white-label-sign-in/white-label-sign-in.service.test.ts` | 0 | 36 | 0 |
| `apps/shop-admin/e2e/axe.spec.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/code-registry.spec.ts` | 0 | 0 | 2 |
| `apps/shop-admin/e2e/direct-sale-payout.spec.ts` | 0 | 1 | 0 |
| `apps/shop-admin/e2e/gallery-sales.spec.ts` | 0 | 0 | 2 |
| `apps/shop-admin/e2e/local/editorial-exhibition.journey.ts` | 1 | 0 | 0 |
| `apps/shop-admin/e2e/local/sign-in-local-staff.setup.ts` | 0 | 6 | 0 |
| `apps/shop-admin/e2e/original-sales.spec.ts` | 0 | 1 | 0 |
| `apps/shop-admin/e2e/overlay-motion.spec.ts` | 0 | 1 | 1 |
| `apps/shop-admin/e2e/pages-visual.spec.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/panel-motion.spec.ts` | 0 | 1 | 2 |
| `apps/shop-admin/e2e/read-surfaces.spec.ts` | 0 | 1 | 0 |
| `apps/shop-admin/e2e/release-alert-sends.spec.ts` | 0 | 0 | 3 |
| `apps/shop-admin/e2e/staff-roles.spec.ts` | 0 | 6 | 3 |
| `apps/shop-admin/e2e/stock-holds.spec.ts` | 0 | 1 | 0 |
| `apps/shop-admin/e2e/stock-location.spec.ts` | 0 | 3 | 2 |
| `apps/shop-admin/e2e/support/flush-auth-rate-limits.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/support/lax-admin-pages.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/support/page-session.ts` | 0 | 1 | 1 |
| `apps/shop-admin/e2e/support/release-alert-fixtures.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/support/staff-sign-in.ts` | 0 | 0 | 3 |
| `apps/shop-admin/e2e/support/storefront.ts` | 0 | 1 | 0 |
| `apps/shop-admin/e2e/support/test.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/third-party-sales.spec.ts` | 0 | 1 | 0 |
| `apps/shop-admin/e2e/zoho-mirror-badge.spec.ts` | 0 | 0 | 1 |
| `apps/shop-admin/e2e/zoho-mirror-orders-column.spec.ts` | 0 | 0 | 1 |
| `apps/shop-admin/src/app/(staff)/old-panel-links.test.ts` | 0 | 1 | 0 |
| `apps/shop-admin/src/app/(staff)/orders/[orderId]/page.test.tsx` | 0 | 0 | 1 |
| `apps/shop-admin/src/app/api/auth/step-up-reauth.round-trip.test.ts` | 0 | 0 | 2 |
| `apps/shop-admin/src/app/root-error-pages.test.tsx` | 0 | 0 | 1 |
| `apps/shop-admin/src/components/artwork-consignor/consignor-section.client.test.tsx` | 2 | 0 | 0 |
| `apps/shop-admin/src/components/artworks/artwork-editor.client.test.tsx` | 11 | 0 | 0 |
| `apps/shop-admin/src/components/artworks/artwork-list.client.test.tsx` | 1 | 0 | 0 |
| `apps/shop-admin/src/components/artworks/artwork-thumbnail.test.tsx` | 2 | 4 | 0 |
| `apps/shop-admin/src/components/artworks/offer-at-auction-dialog.client.test.tsx` | 30 | 0 | 2 |
| `apps/shop-admin/src/components/audit/audit-log-list.client.test.tsx` | 0 | 2 | 0 |
| `apps/shop-admin/src/components/clients/client-record-page.client.test.tsx` | 1 | 3 | 0 |
| `apps/shop-admin/src/components/consignor-agreements/agreements-section.client.test.tsx` | 7 | 0 | 0 |
| `apps/shop-admin/src/components/editorial-block-editor.client.test.tsx` | 0 | 3 | 0 |
| `apps/shop-admin/src/components/editorial/editorial-editor.client.test.tsx` | 5 | 0 | 0 |
| `apps/shop-admin/src/components/editorial/editorial-image-field.test.tsx` | 0 | 2 | 0 |
| `apps/shop-admin/src/components/editorial/editorial-list.client.test.tsx` | 5 | 0 | 0 |
| `apps/shop-admin/src/components/editorial/editorial-read-only.client.test.tsx` | 1 | 0 | 0 |
| `apps/shop-admin/src/components/enquiries/enquiries-list.client.test.tsx` | 0 | 3 | 0 |
| `apps/shop-admin/src/components/from-zoho/all-from-zoho-list.client.test.tsx` | 5 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/catalogue-changes.client.test.tsx` | 8 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/from-zoho-record.client.test.tsx` | 20 | 2 | 0 |
| `apps/shop-admin/src/components/from-zoho/link-dialogs.client.test.tsx` | 15 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/link-lax-art-report.client.test.tsx` | 7 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/listing-check-section.client.test.tsx` | 2 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/offer-on-lax-art-dialog.client.test.tsx` | 23 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/sold-attention-section.client.test.tsx` | 3 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/sync-health-view.client.test.tsx` | 3 | 0 | 0 |
| `apps/shop-admin/src/components/from-zoho/use-queue-frame.client.test.tsx` | 2 | 0 | 0 |
| `apps/shop-admin/src/components/help/help-article-editor.client.test.tsx` | 1 | 0 | 0 |
| `apps/shop-admin/src/components/home-features/home-feature-list.client.test.tsx` | 2 | 4 | 0 |
| `apps/shop-admin/src/components/lax-staff-access-provider.client.test.tsx` | 0 | 0 | 2 |
| `apps/shop-admin/src/components/record-lists-row-open.client.test.tsx` | 0 | 0 | 1 |
| `apps/shop-admin/src/components/requests/sale-requests-list.client.test.tsx` | 1 | 0 | 0 |
| `apps/shop-admin/src/components/staff/staff-list.client.test.tsx` | 0 | 6 | 0 |
| `apps/shop-admin/src/components/work-queues.client.test.tsx` | 0 | 0 | 1 |
| `apps/shop-admin/src/lib/edition-run-form.test.ts` | 1 | 0 | 0 |
| `apps/shop-admin/src/lib/editorial-entity-forms.test.ts` | 3 | 4 | 0 |
| `apps/shop-admin/src/lib/editorial-preview.test.ts` | 1 | 2 | 0 |
| `apps/shop-admin/src/lib/editorial-validation.test.ts` | 0 | 3 | 0 |
| `apps/shop-admin/src/lib/offer-at-auction-links.test.ts` | 3 | 0 | 0 |
| `apps/shop-admin/src/lib/offer-on-lax-art-form.test.ts` | 2 | 0 | 0 |
| `apps/shop-admin/src/lib/saved-views-port.client.test.ts` | 0 | 0 | 1 |
| `apps/shop-admin/src/middleware.test.ts` | 0 | 0 | 1 |
| `apps/shop-admin/src/motion-staff.test.ts` | 0 | 0 | 2 |
| `apps/shop-admin/src/server/application/exchange-shop-api-token.test.ts` | 0 | 1 | 0 |
| `apps/shop-admin/src/server/domain/admin-nav.vm.test.ts` | 1 | 0 | 0 |
| `apps/shop-admin/src/server/domain/artwork-consignor.vm.test.ts` | 2 | 0 | 0 |
| `apps/shop-admin/src/server/domain/artwork-list.vm.test.ts` | 4 | 0 | 0 |
| `apps/shop-admin/src/server/domain/audit-log.vm.test.ts` | 0 | 4 | 0 |
| `apps/shop-admin/src/server/domain/consignor-agreement.vm.test.ts` | 4 | 0 | 0 |
| `apps/shop-admin/src/server/domain/csrf-policy.test.ts` | 0 | 1 | 0 |
| `apps/shop-admin/src/server/domain/editorial-links.vm.test.ts` | 2 | 0 | 0 |
| `apps/shop-admin/src/server/domain/editorial-list.vm.test.ts` | 1 | 0 | 0 |
| `apps/shop-admin/src/server/domain/enquiry-detail.vm.test.ts` | 1 | 8 | 0 |
| `apps/shop-admin/src/server/domain/gallery-sale.vm.test.ts` | 2 | 0 | 0 |
| `apps/shop-admin/src/server/domain/order-list.vm.test.ts` | 1 | 0 | 0 |
| `apps/shop-admin/src/server/domain/staff-directory.vm.test.ts` | 0 | 3 | 1 |
| `apps/shop-admin/src/server/domain/staff-identity.vm.test.ts` | 0 | 2 | 0 |
| `apps/shop-admin/src/server/domain/staff-role-label.vm.test.ts` | 0 | 0 | 1 |
| `apps/shop-admin/src/server/domain/where-it-is.vm.test.ts` | 13 | 0 | 0 |
| `apps/shop-admin/src/server/domain/zoho-link.vm.test.ts` | 5 | 0 | 0 |
| `apps/shop-admin/src/server/domain/zoho-register.vm.test.ts` | 14 | 0 | 1 |
| `apps/shop-admin/src/server/domain/zoho-sync-health.vm.test.ts` | 1 | 0 | 0 |
| `apps/shop-admin/src/server/infrastructure/http-staff-tools-access.test.ts` | 0 | 1 | 0 |
| `apps/shop-admin/src/test/queue-panel.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/app.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/application/admin/lax-admin-role-migration-report.test.ts` | 0 | 7 | 1 |
| `apps/shop-api/src/application/admin/original-move.service.test.ts` | 19 | 0 | 0 |
| `apps/shop-api/src/application/admin/reopen-art-listing.service.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/application/alerts/alert-digests.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/application/alerts/follow-alerts.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/artwork-register-review.service.test.ts` | 5 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/catalogue-change.service.test.ts` | 6 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/catalogue-change.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/code-registry.service.integration.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/application/artwork-register/offer-on-lax-art.service.test.ts` | 6 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/sold-attention-review.service.test.ts` | 4 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/where-it-is.presenter.test.ts` | 9 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/zoho-link-differences.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/application/artwork-register/zoho-link.service.test.ts` | 8 | 0 | 0 |
| `apps/shop-api/src/application/deletion-eligibility.service.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/application/edition-runs/edition-run-services.test.ts` | 1 | 0 | 1 |
| `apps/shop-api/src/application/handlers/get-public-artwork.handler.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/application/home-features/home-features.service.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/application/lax-portfolio/lax-portfolio.handler.test.ts` | 0 | 4 | 0 |
| `apps/shop-api/src/application/lax-portfolio/shop-portfolio-money.contract.test.ts` | 0 | 2 | 0 |
| `apps/shop-api/src/application/lax-portfolio/shop-portfolio.adapter.test.ts` | 2 | 15 | 0 |
| `apps/shop-api/src/application/legacy-thelax/legacy-thelax-redirects.test.ts` | 0 | 1 | 0 |
| `apps/shop-api/src/domain/storefront-origins.test.ts` | 0 | 17 | 0 |
| `apps/shop-api/src/env.test.ts` | 2 | 5 | 0 |
| `apps/shop-api/src/infrastructure/alerts/back-in-stock-links.test.ts` | 0 | 4 | 0 |
| `apps/shop-api/src/infrastructure/alerts/release-alert-send-log.store.integration.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/infrastructure/alerts/shop-alert-retention.integration.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/alerts/shop-alert-stores.integration.test.ts` | 4 | 3 | 0 |
| `apps/shop-api/src/infrastructure/alerts/shop-alert-urls.test.ts` | 3 | 3 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-admin-people-lists.integration.test.ts` | 0 | 3 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-artwork-catalogue-admin.integration.test.ts` | 3 | 0 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-artwork-catalogue.integration.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-artwork-interest.integration.test.ts` | 1 | 3 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-editorial-content-fields.integration.test.ts` | 0 | 1 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-general-enquiry-alert.integration.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-lax-art-offer.integration.test.ts` | 4 | 0 | 0 |
| `apps/shop-api/src/infrastructure/drizzle-lead.reader.integration.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/infrastructure/drizzle-zoho-link.integration.test.ts` | 5 | 0 | 0 |
| `apps/shop-api/src/infrastructure/edition-runs/zoho-print-catalogue.integration.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/gallery/gallery-sale-race.integration.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/infrastructure/home-features/home-features.integration.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/lax-shop-staff-roles.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/register-original-offers.test.ts` | 3 | 0 | 0 |
| `apps/shop-api/src/infrastructure/scheduler/gallery-sale-listings.integration.test.ts` | 1 | 0 | 1 |
| `apps/shop-api/src/infrastructure/seed/catalogue-seed.integration.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/infrastructure/seed/demo-shop-states-seed.integration.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/infrastructure/seed/editorial-showcase-seed.integration.test.ts` | 0 | 1 | 0 |
| `apps/shop-api/src/infrastructure/seed/seed-scripts-guard.test.ts` | 0 | 6 | 0 |
| `apps/shop-api/src/infrastructure/shop-connect-payouts.integration.test.ts` | 1 | 8 | 0 |
| `apps/shop-api/src/infrastructure/stripe-shop-checkout.gateway.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-artwork-catalogue.routes.test.ts` | 6 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-editorial-story-cover.routes.test.ts` | 3 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-editorial.routes.test.ts` | 2 | 1 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-help.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-offer-at-auction.routes.test.ts` | 3 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-offer-on-lax-art.routes.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-people-lists.routes.test.ts` | 0 | 1 | 0 |
| `apps/shop-api/src/routes/admin/v1/admin-read.routes.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/routes/admin/v1/admin-stock-location.routes.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/routes/admin/v1/admin-zoho-link.routes.test.ts` | 5 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/art-cache-invalidation.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/edition-runs.routes.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/routes/admin/v1/home-features.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/admin/v1/route-capability.guard.test.ts` | 0 | 0 | 1 |
| `apps/shop-api/src/routes/internal/inventory-art-listing-lookup.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/internal/inventory-art-listing.routes.test.ts` | 3 | 0 | 0 |
| `apps/shop-api/src/routes/internal/inventory-zoho-print-catalogue.routes.test.ts` | 3 | 0 | 0 |
| `apps/shop-api/src/routes/v1/account-email-alerts.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/v1/artworks.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/v1/categories.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/routes/v1/delivery-quote-request.routes.test.ts` | 0 | 2 | 0 |
| `apps/shop-api/src/routes/v1/editorial.routes.test.ts` | 0 | 1 | 0 |
| `apps/shop-api/src/routes/v1/orders.routes.test.ts` | 0 | 4 | 0 |
| `apps/shop-api/src/routes/v1/portal-lax-portfolio.routes.test.ts` | 0 | 3 | 0 |
| `apps/shop-api/src/routes/v1/release-alerts.routes.test.ts` | 1 | 0 | 0 |
| `apps/shop-api/src/scheduler/tasks/alert-digest.task.test.ts` | 2 | 0 | 0 |
| `apps/shop-api/src/scheduler/tasks/linked-listing-sync.task.test.ts` | 5 | 0 | 0 |
| `apps/shop-identity/src/env.test.ts` | 0 | 5 | 0 |
| `apps/shop-identity/src/ssf.test.ts` | 0 | 1 | 0 |
| `apps/shop/e2e/artwork-detail.spec.ts` | 1 | 0 | 0 |
| `apps/shop/e2e/buyer-flow.spec.ts` | 0 | 1 | 0 |
| `apps/shop/e2e/checkout-layout-shift.spec.ts` | 0 | 1 | 0 |
| `apps/shop/e2e/first-login.spec.ts` | 0 | 1 | 0 |
| `apps/shop/e2e/hosted-auth-two-factor.spec.ts` | 0 | 1 | 0 |
| `apps/shop/e2e/hosted-auth.spec.ts` | 8 | 0 | 0 |
| `apps/shop/e2e/paid-order.spec.ts` | 0 | 1 | 0 |
| `apps/shop/e2e/shop-v1-phase1.spec.ts` | 1 | 0 | 0 |
| `apps/shop/src/app/actions/checkout-return-origin.test.ts` | 0 | 5 | 0 |
| `apps/shop/src/app/error.test.tsx` | 1 | 0 | 0 |
| `apps/shop/src/app/global-error.test.tsx` | 4 | 0 | 0 |
| `apps/shop/src/app/merchandise/merchandise-states.test.tsx` | 1 | 0 | 0 |
| `apps/shop/src/components/artwork/artwork-edition-sections.test.tsx` | 3 | 3 | 0 |
| `apps/shop/src/components/header/shop-header-account-utility.test.tsx` | 2 | 3 | 0 |
| `apps/shop/src/components/home/sections/home-sections.test.tsx` | 2 | 0 | 0 |
| `apps/shop/src/components/media/shop-media-image.test.tsx` | 1 | 2 | 0 |
| `apps/shop/src/components/policies/shop-policy-route.test.tsx` | 0 | 5 | 0 |
| `apps/shop/src/components/shop-empty-states.test.tsx` | 2 | 1 | 0 |
| `apps/shop/src/content/footer-nav.config.test.ts` | 2 | 0 | 0 |
| `apps/shop/src/content/policies/shop-policies.test.ts` | 4 | 1 | 0 |
| `apps/shop/src/env.test.ts` | 0 | 2 | 0 |
| `apps/shop/src/lib/account/shop-account-routes.test.ts` | 5 | 2 | 0 |
| `apps/shop/src/lib/artwork/artwork-product-page.vm.test.ts` | 3 | 0 | 0 |
| `apps/shop/src/lib/checkout/checkout-return-urls.server.test.ts` | 0 | 4 | 0 |
| `apps/shop/src/lib/checkout/express-checkout/express-checkout-flow.test.ts` | 0 | 2 | 0 |
| `apps/shop/src/lib/ecosystem/product-directory.server.test.ts` | 2 | 7 | 0 |
| `apps/shop/src/lib/ecosystem/shop-header-nav.server.test.ts` | 1 | 0 | 0 |
| `apps/shop/src/lib/home/home-browse-paths.test.ts` | 1 | 0 | 0 |
| `apps/shop/src/lib/home/home-cover.adapter.test.ts` | 2 | 2 | 0 |
| `apps/shop/src/lib/home/home-page.vm.test.ts` | 5 | 0 | 0 |
| `apps/shop/src/lib/lax-account-url.test.ts` | 0 | 2 | 0 |
| `apps/shop/src/lib/original-artwork-url.server.test.ts` | 3 | 0 | 0 |
| `apps/shop/src/lib/original-works-redirect.test.ts` | 3 | 0 | 0 |
| `apps/shop/src/lib/policies/shop-policy-publication.test.ts` | 0 | 3 | 0 |
| `apps/shop/src/lib/presenters/artwork-product-presenters.test.ts` | 1 | 0 | 0 |
| `apps/shop/src/lib/security/express-checkout-headers.test.ts` | 0 | 5 | 0 |
| `apps/shop/src/lib/seo/shop-indexing.test.ts` | 0 | 10 | 0 |
| `apps/shop/src/lib/shop-footer.vm.test.ts` | 5 | 0 | 0 |
| `apps/shop/src/lib/shop-identity.server.test.ts` | 0 | 5 | 0 |
| `apps/shop/src/middleware.retired-account.test.ts` | 1 | 0 | 0 |
| `apps/web/e2e/README.md` | 0 | 13 | 1 |
| `apps/web/e2e/account-switching.spec.ts` | 0 | 1 | 0 |
| `apps/web/e2e/bid-blockers.spec.ts` | 0 | 1 | 0 |
| `apps/web/e2e/bid-flow.spec.ts` | 0 | 3 | 0 |
| `apps/web/e2e/buyer-account-stability.spec.ts` | 0 | 1 | 0 |
| `apps/web/e2e/helpers/auth.ts` | 0 | 14 | 0 |
| `apps/web/e2e/helpers/overlay-motion.ts` | 0 | 0 | 1 |
| `apps/web/e2e/org-roles-delete-draft.spec.ts` | 0 | 2 | 0 |
| `apps/web/e2e/org-roles-owner.spec.ts` | 0 | 1 | 0 |
| `apps/web/e2e/public-a11y.spec.ts` | 0 | 1 | 0 |
| `apps/web/e2e/staff-two-step-required.spec.ts` | 0 | 1 | 0 |
| `apps/web/e2e/two-factor.spec.ts` | 1 | 0 | 0 |
| `apps/web/e2e/view-transition-css.spec.ts` | 4 | 0 | 0 |
| `apps/web/src/app/(client)/bids/export/route.test.ts` | 0 | 3 | 0 |
| `apps/web/src/app/(client)/client-redirect-pages.test.ts` | 1 | 0 | 0 |
| `apps/web/src/app/(client)/collection/export/route.test.ts` | 0 | 5 | 0 |
| `apps/web/src/app/(client)/layout.accounts-unavailable.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/app/(client)/layout.restore.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/app/(client)/legal-entities/[legalEntityId]/payouts/[payoutId]/statement/route.test.ts` | 0 | 3 | 0 |
| `apps/web/src/app/(client)/organisations/invitations/accept/[token]/confirm/route.test.ts` | 0 | 2 | 0 |
| `apps/web/src/app/(client)/restore-account/route.test.ts` | 0 | 2 | 0 |
| `apps/web/src/app/(client)/switch-account/route.test.ts` | 1 | 11 | 0 |
| `apps/web/src/app/(marketing)/contact/actions.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/(marketing)/policy-headings-case.test.ts` | 1 | 0 | 0 |
| `apps/web/src/app/(marketing)/sell/private-sales/actions.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/(task)/layout.test.tsx` | 0 | 0 | 2 |
| `apps/web/src/app/api/admin/flash/route.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/api/attribution/route.test.ts` | 0 | 6 | 0 |
| `apps/web/src/app/api/auth/backchannel-logout/route.test.ts` | 0 | 3 | 0 |
| `apps/web/src/app/api/auth/callback/lax-bid-web/route.test.ts` | 0 | 13 | 0 |
| `apps/web/src/app/api/auth/login/route.test.ts` | 0 | 5 | 0 |
| `apps/web/src/app/api/auth/logout/route.test.ts` | 0 | 8 | 0 |
| `apps/web/src/app/api/auth/me/route.test.ts` | 0 | 2 | 0 |
| `apps/web/src/app/api/auth/sso-probe/route.test.ts` | 0 | 4 | 0 |
| `apps/web/src/app/api/auth/ws-ticket/route.test.ts` | 0 | 4 | 0 |
| `apps/web/src/app/api/bff/[...path]/route.test.ts` | 0 | 15 | 0 |
| `apps/web/src/app/api/display/[...path]/route.test.ts` | 0 | 4 | 0 |
| `apps/web/src/app/api/flash/route.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/api/lots/[id]/me/route.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/api/revalidate/route.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/api/sales/[id]/me/route.test.ts` | 0 | 1 | 0 |
| `apps/web/src/app/global-error.test.tsx` | 3 | 0 | 0 |
| `apps/web/src/app/manifest.test.ts` | 1 | 0 | 0 |
| `apps/web/src/app/not-found.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/app/q/[shortCode]/route.test.ts` | 0 | 2 | 0 |
| `apps/web/src/components/admin/atg/atg-sale-link-section.test.tsx` | 1 | 1 | 2 |
| `apps/web/src/components/admin/data-requests/data-request-view.test.tsx` | 5 | 0 | 0 |
| `apps/web/src/components/admin/event-rsvps/onsite-event-detail.test.tsx` | 0 | 2 | 0 |
| `apps/web/src/components/admin/event-rsvps/onsite-event-form.test.tsx` | 0 | 3 | 0 |
| `apps/web/src/components/admin/finance/accounting-queue-list.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/components/admin/lot-detail/lot-detail-shell.test.tsx` | 3 | 0 | 0 |
| `apps/web/src/components/admin/lots/use-lot-actions.test.tsx` | 13 | 0 | 3 |
| `apps/web/src/components/admin/people-detail-shell.test.tsx` | 0 | 0 | 2 |
| `apps/web/src/components/admin/people/staff-access-review-list.test.tsx` | 0 | 0 | 3 |
| `apps/web/src/components/admin/people/staff-roles-section.test.tsx` | 0 | 0 | 13 |
| `apps/web/src/components/admin/people/use-person-actions.test.tsx` | 1 | 0 | 2 |
| `apps/web/src/components/admin/private-sales/artwork-option.test.tsx` | 3 | 0 | 0 |
| `apps/web/src/components/admin/private-sales/convert-enquiry-dialog.test.tsx` | 12 | 0 | 0 |
| `apps/web/src/components/admin/private-sales/deal-artwork.test.tsx` | 5 | 0 | 1 |
| `apps/web/src/components/admin/private-sales/settlement-follow-up-notice.test.tsx` | 2 | 0 | 0 |
| `apps/web/src/components/admin/sale-detail/sale-atg-card.test.tsx` | 0 | 0 | 3 |
| `apps/web/src/components/admin/sale-detail/sale-detail-shell.test.tsx` | 4 | 1 | 0 |
| `apps/web/src/components/admin/sale-detail/tabs/atg-tab.test.tsx` | 4 | 0 | 0 |
| `apps/web/src/components/admin/sale-detail/tabs/sale-on-atg-empty-state.test.tsx` | 0 | 0 | 1 |
| `apps/web/src/components/admin/sales/sale-row-actions.test.tsx` | 3 | 0 | 2 |
| `apps/web/src/components/admin/staff/platform-user-picker.test.ts` | 0 | 2 | 0 |
| `apps/web/src/components/admin/staff/staff-member-picker.test.ts` | 0 | 5 | 0 |
| `apps/web/src/components/admin/unlinked-originals/block-unlinked-publishing.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/components/admin/unlinked-originals/unlinked-originals-list.test.tsx` | 3 | 0 | 0 |
| `apps/web/src/components/admin/xero-integration-panel.test.tsx` | 0 | 2 | 0 |
| `apps/web/src/components/app/app-route-error.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/components/auth/auctions-sign-in-details-form.test.tsx` | 0 | 2 | 0 |
| `apps/web/src/components/auth/auctions-sign-in-notice.test.tsx` | 0 | 1 | 7 |
| `apps/web/src/components/dashboard/overview/compliance-status-strip.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/components/dashboard/purchases/delivery-panel.test.tsx` | 1 | 1 | 0 |
| `apps/web/src/components/dashboard/purchases/purchase-detail.test.tsx` | 0 | 1 | 0 |
| `apps/web/src/components/kyc/kyc-verification-launcher.test.tsx` | 0 | 4 | 0 |
| `apps/web/src/components/layout/account-menu-items.test.tsx` | 3 | 0 | 0 |
| `apps/web/src/components/layout/account-menu/client-account-menu.test.tsx` | 2 | 0 | 0 |
| `apps/web/src/components/layout/account-switcher/account-switcher-sheet.test.tsx` | 2 | 0 | 0 |
| `apps/web/src/components/layout/account-zone-preference.test.tsx` | 5 | 0 | 0 |
| `apps/web/src/components/layout/bid-phone-menu.test.tsx` | 4 | 2 | 0 |
| `apps/web/src/components/layout/footer-account-links.test.ts` | 2 | 0 | 0 |
| `apps/web/src/components/layout/footer-link-groups.test.ts` | 1 | 0 | 0 |
| `apps/web/src/components/layout/lax-logo.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/components/layout/site-header.test.tsx` | 5 | 2 | 0 |
| `apps/web/src/components/lot-card/lot-card-figures.test.tsx` | 0 | 0 | 2 |
| `apps/web/src/components/lot-card/lot-card-line.test.tsx` | 0 | 0 | 3 |
| `apps/web/src/components/marketing/atg-external-bidding.test.tsx` | 0 | 9 | 41 |
| `apps/web/src/components/marketing/faq/faq-data.bidding.test.ts` | 1 | 0 | 0 |
| `apps/web/src/components/marketing/lot-quick-look/card-extras.external.test.tsx` | 0 | 0 | 1 |
| `apps/web/src/components/marketing/lot-quick-look/mappers.external.test.ts` | 0 | 0 | 2 |
| `apps/web/src/components/sections/home/get-home-data.test.ts` | 0 | 0 | 1 |
| `apps/web/src/components/sections/home/sections/home-also-live-row.test.tsx` | 0 | 0 | 2 |
| `apps/web/src/components/sections/home/sections/home-live-card-action.test.tsx` | 0 | 0 | 2 |
| `apps/web/src/components/sections/home/sections/home-lot.test.tsx` | 0 | 0 | 1 |
| `apps/web/src/components/sections/home/sections/home-notable-results.test.tsx` | 1 | 0 | 0 |
| `apps/web/src/components/sections/results/results-sale-row.test.tsx` | 0 | 0 | 3 |
| `apps/web/src/components/sections/saleroom/mappers.test.ts` | 0 | 0 | 2 |
| `apps/web/src/components/sections/sales/sales-view-models.test.ts` | 0 | 0 | 1 |
| `apps/web/src/components/task/task-route-header.test.tsx` | 0 | 5 | 3 |
| `apps/web/src/components/workspace/workspace-shell-parts.test.tsx` | 3 | 0 | 0 |
| `apps/web/src/lib/actions/admin/admin-private-sales.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/admin/data-requests/data-request-timeline.test.ts` | 4 | 0 | 0 |
| `apps/web/src/lib/admin/data-requests/sent-copy.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/admin/email-delivery/email-delivery.vm.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/admin/load-staff-products.test.ts` | 0 | 0 | 4 |
| `apps/web/src/lib/admin/lots/lax-art-return.test.ts` | 3 | 0 | 0 |
| `apps/web/src/lib/admin/people/people-staff-lists.vm.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/admin/people/staff-access-presenter.test.ts` | 0 | 0 | 2 |
| `apps/web/src/lib/admin/people/staff-access-review.vm.test.ts` | 0 | 0 | 3 |
| `apps/web/src/lib/admin/people/staff-roles.vm.test.ts` | 0 | 0 | 7 |
| `apps/web/src/lib/admin/private-sales/deal-artwork.vm.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/admin/private-sales/private-sale-errors.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/admin/sales/sale-atg-actions.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/admin/sales/sale-atg-card.vm.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/admin/sales/sale-state-line.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/admin/sales/sales-staff-list.vm.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/admin/staff-email-change.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/admin/staff-kit-status.test.ts` | 3 | 0 | 0 |
| `apps/web/src/lib/admin/unlinked-originals/load-unlinked-originals-page.test.ts` | 3 | 0 | 0 |
| `apps/web/src/lib/analytics/marketing-attribution-cookie.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/analytics/sanitize-page-url.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/atg/sale-link-lock.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/auth/auctions-return-target.test.ts` | 0 | 15 | 1 |
| `apps/web/src/lib/auth/auctions-sign-in.test.ts` | 0 | 12 | 0 |
| `apps/web/src/lib/auth/magic-link-verify-url.test.ts` | 0 | 8 | 0 |
| `apps/web/src/lib/auth/safe-next-path.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/auth/services/send-verification-email.service.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/auth/silent-sign-in/apply-silent-sign-in-edge.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/auth/silent-sign-in/sso-probe-guard.server.test.ts` | 0 | 5 | 0 |
| `apps/web/src/lib/bff/auth-entry-intent.server.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/bff/loopback-host.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/bff/public-origin-url.server.test.ts` | 0 | 4 | 0 |
| `apps/web/src/lib/bff/start-bid-authorization.server.test.ts` | 0 | 4 | 0 |
| `apps/web/src/lib/catalog/atg-bid-link.test.ts` | 0 | 9 | 0 |
| `apps/web/src/lib/catalog/atg-catalog-display.test.ts` | 0 | 0 | 2 |
| `apps/web/src/lib/catalog/atg-lot-line.test.ts` | 0 | 0 | 3 |
| `apps/web/src/lib/catalog/atg-lot-page.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/connect/connect-gap-copy.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/contact/http-contact-dispatcher.server.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/data/http/email-unsubscribe.server.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/data/http/kyc.server.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/data/http/newsletter-subscribe.server.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/data/http/parse.test.ts` | 0 | 1 | 1 |
| `apps/web/src/lib/data/http/parse/session.parse.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/data/http/server-request-headers.test.ts` | 1 | 5 | 0 |
| `apps/web/src/lib/home-sections/build-home-sections.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/home-sections/live-card-action.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/home-sections/lot-card.test.ts` | 0 | 0 | 2 |
| `apps/web/src/lib/home-sections/notable-results.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/home-sections/press-selling.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/home-sections/results-band.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/hotkeys/client-global-hotkeys.test.tsx` | 0 | 0 | 1 |
| `apps/web/src/lib/kyc/kyc-return-url.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/lax-account-url.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/legal-entity/acting-context.actions.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/legal-entity/acting-context.server.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/legal-entity/client-acting-context.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/legal-entity/org-module-enabled.test.ts` | 4 | 7 | 0 |
| `apps/web/src/lib/legal-entity/sign-in-restore.server.test.ts` | 0 | 12 | 0 |
| `apps/web/src/lib/lot-price-display.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/marketing/archive-redirect.test.ts` | 0 | 5 | 0 |
| `apps/web/src/lib/marketing/lot-page-vm.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/marketing/saleroom-page-vm.test.ts` | 0 | 0 | 1 |
| `apps/web/src/lib/media/bid-image-hosts.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/media/resolve-media-src.test.ts` | 0 | 4 | 0 |
| `apps/web/src/lib/navigation/account-link.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/navigation/account-menu-model.test.ts` | 7 | 0 | 0 |
| `apps/web/src/lib/navigation/account-sub-nav.vm.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/navigation/client-nav-model.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/navigation/header-account-menu.vm.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/navigation/switch-confirmation.vm.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/notifications/alert-matrix.test.ts` | 1 | 0 | 0 |
| `apps/web/src/lib/pay/pay-page.vm.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/pay/pay-progress.vm.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/preferences/seed-theme-cookie.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/private-sales/enquiry-link.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/purchases/purchase-delivery.vm.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/pwa/offline-page.test.ts` | 2 | 0 | 0 |
| `apps/web/src/lib/pwa/service-worker.test.ts` | 0 | 3 | 0 |
| `apps/web/src/lib/security/fetch-metadata.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/seo/is-indexing-allowed.test.ts` | 3 | 10 | 0 |
| `apps/web/src/lib/seo/press/jsonld.test.ts` | 0 | 2 | 0 |
| `apps/web/src/lib/seo/press/rss.test.ts` | 1 | 1 | 0 |
| `apps/web/src/lib/seo/request-hostname.test.ts` | 2 | 4 | 0 |
| `apps/web/src/lib/site-url.test.ts` | 0 | 6 | 0 |
| `apps/web/src/lib/socket-chunk-recovery.client.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/socket.test.ts` | 0 | 1 | 0 |
| `apps/web/src/lib/time/viewer-zone.server.test.ts` | 1 | 0 | 0 |
| `apps/web/src/middleware.test.ts` | 9 | 7 | 0 |
| `apps/worker/src/alerts/bid-sale-announcer.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/alerts/cover-image.test.ts` | 0 | 1 | 0 |
| `apps/worker/src/alerts/sender-from.test.ts` | 5 | 10 | 0 |
| `apps/worker/src/anonymisation/lax-auctions-use-erasure.integration.test.ts` | 0 | 0 | 2 |
| `apps/worker/src/container/worker-store-role-contract.integration.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/env.test.ts` | 3 | 1 | 0 |
| `apps/worker/src/finance/accounting/accounting-invoice-copy.service.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/finance/accounting/bid-invoice-books.integration.test.ts` | 0 | 4 | 0 |
| `apps/worker/src/finance/accounting/bid-invoice-email.test.ts` | 0 | 1 | 0 |
| `apps/worker/src/finance/accounting/shop-invoice-books.integration.test.ts` | 0 | 1 | 0 |
| `apps/worker/src/finance/accounting/shop-invoice-copy.service.test.ts` | 0 | 1 | 0 |
| `apps/worker/src/finance/accounting/shop-original-books.integration.test.ts` | 0 | 1 | 0 |
| `apps/worker/src/finance/accounting/stripe-books-sync.service.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/infrastructure/postmark-email.sender.test.ts` | 2 | 25 | 0 |
| `apps/worker/src/integrations/atg/atg-config.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/integrations/atg/atg-sold-register.test.ts` | 2 | 0 | 0 |
| `apps/worker/src/integrations/atg/atg-sync-service.test.ts` | 3 | 0 | 0 |
| `apps/worker/src/integrations/atg/gap-http-adapter.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/integrations/crm/crm-deal-refund-fields.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/crm/crm-enquiry-sync.test.ts` | 2 | 0 | 0 |
| `apps/worker/src/integrations/crm/crm-event-mappers.test.ts` | 11 | 2 | 0 |
| `apps/worker/src/integrations/crm/crm-shop-order-sync.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/crm/handlers/crm-deal-sync-handler.test.ts` | 7 | 0 | 0 |
| `apps/worker/src/integrations/crm/handlers/crm-lead-conversion-handler.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/crm/handlers/crm-person-lead-status.test.ts` | 2 | 0 | 0 |
| `apps/worker/src/integrations/crm/handlers/crm-subject-erasure-held-data.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/compute-zoho-listing.test.ts` | 20 | 6 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/fixtures/coql-product-listing.json` | 1 | 1 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/fixtures/sandbox-listing-fields.json` | 8 | 0 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/listing-facts.fixture.ts` | 0 | 3 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/plan-listing-update.test.ts` | 3 | 2 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/zoho-listing-env.test.ts` | 1 | 2 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/zoho-listing-products.test.ts` | 4 | 1 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/zoho-listing-sync.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/zoho-listing-writeback.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/zoho/artwork/listing/zoho-listing.integration.test.ts` | 4 | 4 | 0 |
| `apps/worker/src/integrations/zoho/artwork/sold-while-live-sync.test.ts` | 3 | 0 | 0 |
| `apps/worker/src/integrations/zoho/catalogue/assess-print-run.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/zoho/catalogue/bid-item-writes.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/zoho/catalogue/bid-items.integration.test.ts` | 5 | 3 | 1 |
| `apps/worker/src/integrations/zoho/catalogue/catalogue-flip.test.ts` | 5 | 0 | 0 |
| `apps/worker/src/integrations/zoho/catalogue/catalogue-sync-service.test.ts` | 2 | 0 | 0 |
| `apps/worker/src/integrations/zoho/catalogue/zoho-catalogue-env.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/zoho/fulfilment/zoho-fulfilment-env.test.ts` | 2 | 0 | 0 |
| `apps/worker/src/integrations/zoho/qc/zoho-qc-ready.test.ts` | 1 | 0 | 0 |
| `apps/worker/src/integrations/zoho/zoho-mirror-skip-reasons.contract.test.ts` | 0 | 0 | 1 |
| `apps/worker/src/jobs/collection-can-book.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/jobs/collection-collect-by-reminders.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/jobs/collection-reminders.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/jobs/queued-email-retry.integration.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/projectors/collection-booking-notify.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/projectors/lax-auctions-joined-exclusion.test.ts` | 0 | 0 | 1 |
| `apps/worker/src/projectors/notification-fanout/bidding-registration-fanout.test.ts` | 0 | 10 | 0 |
| `apps/worker/src/projectors/notification-fanout/membership-fanout.test.ts` | 0 | 5 | 0 |
| `apps/worker/src/projectors/notification-fanout/payment-failed-fanout.test.ts` | 0 | 3 | 0 |
| `apps/worker/src/projectors/notification-fanout/payout-fanout.test.ts` | 0 | 3 | 0 |
| `apps/worker/src/projectors/notification-fanout/sale-cancelled-fanout.test.ts` | 0 | 1 | 0 |
| `apps/worker/src/projectors/notification-fanout/sale-past-planned-end-fanout.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/projectors/notification-fanout/saleroom-session-open-fanout.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/projectors/notification-fanout/unapplied-money-fanout.test.ts` | 0 | 10 | 8 |
| `apps/worker/src/projectors/notification-fanout/withdrawal-declined-fanout.test.ts` | 0 | 2 | 0 |
| `apps/worker/src/projectors/payout-transfer-failed-notify.test.ts` | 0 | 6 | 0 |
| `apps/worker/src/services/collect-by-notices.test.ts` | 0 | 4 | 0 |
| `apps/worker/src/services/collection-in-app-notices.test.ts` | 1 | 2 | 0 |
| `apps/worker/src/services/collection-notices.test.ts` | 2 | 8 | 0 |
| `apps/worker/src/subject-export/readme.renderer.test.ts` | 7 | 0 | 0 |
| `apps/worker/src/subject-export/subject-export-assembler.test.ts` | 5 | 0 | 0 |
| `apps/worker/src/subject-export/summary.renderer.test.ts` | 2 | 1 | 0 |
| `apps/ws/src/env.test.ts` | 0 | 2 | 0 |
| `apps/ws/src/handlers/socket-handler-registry.test.ts` | 0 | 4 | 0 |
| `apps/ws/src/resource-authenticator.test.ts` | 0 | 1 | 0 |
| `packages/accounting-domain/src/document.test.ts` | 2 | 0 | 0 |
| `packages/alerts/src/application/engine.test.ts` | 0 | 1 | 0 |
| `packages/alerts/src/domain/digest.test.ts` | 1 | 0 | 0 |
| `packages/alerts/src/links/urls.test.ts` | 0 | 7 | 0 |
| `packages/alerts/src/testing/harness.ts` | 0 | 6 | 0 |
| `packages/artwork-register-contracts/src/auction-offer.test.ts` | 3 | 0 | 0 |
| `packages/artwork-register-contracts/src/consignor-agreement.test.ts` | 2 | 0 | 0 |
| `packages/artwork-register-contracts/src/id-conventions.test.ts` | 0 | 4 | 0 |
| `packages/artwork-register-contracts/src/lax-listing.test.ts` | 8 | 0 | 0 |
| `packages/artwork-register-contracts/src/lock-messages.test.ts` | 8 | 0 | 0 |
| `packages/artwork-register-contracts/src/move-agreement.test.ts` | 2 | 0 | 0 |
| `packages/artwork-register-contracts/src/offer-lock.test.ts` | 5 | 0 | 0 |
| `packages/artwork-register-contracts/src/print-catalogue-apply.test.ts` | 1 | 0 | 0 |
| `packages/artwork-register-contracts/src/sold-in-gallery.test.ts` | 1 | 0 | 0 |
| `packages/artwork-register-contracts/src/sold-while-live.test.ts` | 9 | 0 | 0 |
| `packages/artwork-register-contracts/src/where-it-is.test.ts` | 6 | 0 | 0 |
| `packages/auth/src/contracts.test.ts` | 0 | 17 | 0 |
| `packages/auth/src/hosted-auth-html.test.ts` | 34 | 0 | 1 |
| `packages/auth/src/hosted-auth/brand.test.ts` | 6 | 0 | 1 |
| `packages/auth/src/hosted-auth/browser/sign-up-via.entry.test.ts` | 0 | 0 | 1 |
| `packages/auth/src/hosted-auth/browser/sign-up-via.test.ts` | 0 | 0 | 1 |
| `packages/auth/src/hosted-auth/browser/social-errors.test.ts` | 1 | 0 | 0 |
| `packages/auth/src/hosted-auth/chrome.test.ts` | 8 | 0 | 1 |
| `packages/auth/src/hosted-auth/flow-context.test.ts` | 1 | 0 | 0 |
| `packages/auth/src/hosted-auth/legal-links.test.ts` | 1 | 12 | 0 |
| `packages/auth/src/hosted-auth/pages/login-terms.test.ts` | 1 | 6 | 0 |
| `packages/auth/src/hosted-auth/pages/sign-up-via.test.ts` | 0 | 1 | 1 |
| `packages/auth/src/hosted-auth/scopes.test.ts` | 0 | 0 | 1 |
| `packages/auth/src/hosted-auth/view.test.ts` | 3 | 10 | 3 |
| `packages/auth/src/hosted-passkey-html.test.ts` | 3 | 4 | 0 |
| `packages/auth/src/magic-link-callback.test.ts` | 0 | 8 | 0 |
| `packages/auth/src/middleware.test.ts` | 0 | 8 | 0 |
| `packages/auth/src/oidc-first-party-consent.test.ts` | 4 | 11 | 0 |
| `packages/auth/src/passkey-ceremony.test.ts` | 3 | 0 | 0 |
| `packages/auth/src/plugins/credential-email.test.ts` | 0 | 1 | 0 |
| `packages/auth/src/server-plugins.test.ts` | 0 | 6 | 0 |
| `packages/auth/src/social-sign-in-plugin.test.ts` | 0 | 6 | 0 |
| `packages/auth/src/two-factor-enforcement.test.ts` | 0 | 25 | 0 |
| `packages/branding/tests/brand-identity.test.ts` | 3 | 0 | 1 |
| `packages/branding/tests/family-names.test.ts` | 8 | 0 | 0 |
| `packages/branding/tests/gallery-contact.test.ts` | 1 | 0 | 0 |
| `packages/branding/tests/hosted-auth-assets.test.ts` | 2 | 0 | 0 |
| `packages/branding/tests/lax-motion.test.ts` | 2 | 0 | 0 |
| `packages/branding/tests/lax-social-links.test.ts` | 3 | 1 | 0 |
| `packages/branding/tests/legal-entity.test.ts` | 6 | 0 | 0 |
| `packages/branding/tests/lockup.test.ts` | 1 | 0 | 0 |
| `packages/branding/tests/marketing-chrome.test.ts` | 1 | 0 | 0 |
| `packages/branding/tests/og-image.test.ts` | 2 | 0 | 0 |
| `packages/branding/tests/page-metadata.test.ts` | 18 | 0 | 4 |
| `packages/branding/tests/structured-data.test.ts` | 4 | 0 | 0 |
| `packages/datetime/src/viewer-zone.test.ts` | 1 | 0 | 0 |
| `packages/db/src/api-app-role.contract.test.ts` | 0 | 0 | 1 |
| `packages/db/src/migrate-roles.test.ts` | 0 | 0 | 8 |
| `packages/db/src/migration-0248-lax-admin-staff-roles.integration.test.ts` | 0 | 0 | 1 |
| `packages/db/src/migration-0284-alert-engine.integration.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0292-shop-alert-engine.integration.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0292-shop-alert-engine.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0313-lax-art-draft-from-register.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0318-zoho-link-report.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0328-shop-delivery-regions.test.ts` | 0 | 1 | 0 |
| `packages/db/src/migration-0368-accounting-tables.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0409-bid-home-setting.test.ts` | 1 | 0 | 0 |
| `packages/db/src/migration-0411-zoho-catalogue-sync.test.ts` | 0 | 0 | 1 |
| `packages/db/src/migration-0412-zoho-catalogue-migration.test.ts` | 0 | 0 | 1 |
| `packages/db/src/migration-0413-zoho-catalogue-flip.test.ts` | 0 | 0 | 1 |
| `packages/db/src/scripts/oidc-client-registration.test.ts` | 0 | 7 | 0 |
| `packages/db/src/seed/runners/guarded-seeded-password-reset.test.ts` | 0 | 4 | 0 |
| `packages/db/src/worker-app-role.contract.test.ts` | 0 | 0 | 1 |
| `packages/domain/src/collection-ics.test.ts` | 0 | 4 | 0 |
| `packages/domain/src/staff-state-words.test.ts` | 1 | 0 | 0 |
| `packages/email/src/account-exists.render.test.ts` | 4 | 6 | 0 |
| `packages/email/src/alert-emails.render.test.ts` | 6 | 21 | 0 |
| `packages/email/src/alert-emails.test.ts` | 5 | 4 | 0 |
| `packages/email/src/art-artist-application.render.test.ts` | 0 | 3 | 0 |
| `packages/email/src/art-enquiry-received.render.test.ts` | 0 | 2 | 0 |
| `packages/email/src/bid-enquiry-received.render.test.ts` | 1 | 4 | 0 |
| `packages/email/src/bid-invoice-issued.render.test.ts` | 2 | 1 | 0 |
| `packages/email/src/bid-purchase-problem.render.test.ts` | 0 | 6 | 0 |
| `packages/email/src/bidding-notices.render.test.ts` | 0 | 14 | 0 |
| `packages/email/src/buyer-default-notices.render.test.ts` | 0 | 9 | 0 |
| `packages/email/src/collection-emails.render.test.ts` | 1 | 20 | 0 |
| `packages/email/src/kyc-outcome.render.test.ts` | 1 | 7 | 0 |
| `packages/email/src/kyc-resubmission-required.render.test.ts` | 0 | 1 | 0 |
| `packages/email/src/kyc-retention-hold-notice.render.test.ts` | 0 | 1 | 0 |
| `packages/email/src/lot-fulfilment-update.render.test.ts` | 0 | 2 | 0 |
| `packages/email/src/organisation-team-notices.render.test.ts` | 0 | 4 | 0 |
| `packages/email/src/outbox-service.test.ts` | 0 | 4 | 0 |
| `packages/email/src/payment-receipt.render.test.ts` | 0 | 2 | 0 |
| `packages/email/src/payout-bank-changed-notice.render.test.ts` | 0 | 3 | 0 |
| `packages/email/src/render.test.ts` | 20 | 58 | 0 |
| `packages/email/src/reoffer-notices.render.test.ts` | 0 | 6 | 0 |
| `packages/email/src/sale-past-planned-end-admin-notice.render.test.ts` | 0 | 2 | 0 |
| `packages/email/src/saleroom-session-open-admin-notice.render.test.ts` | 0 | 2 | 0 |
| `packages/email/src/security-notices.render.test.ts` | 27 | 10 | 0 |
| `packages/email/src/shop-invoice-issued.render.test.ts` | 4 | 0 | 0 |
| `packages/email/src/staff-email-change.render.test.ts` | 2 | 7 | 0 |
| `packages/email/src/staff-role-changed.render.test.ts` | 0 | 2 | 5 |
| `packages/email/src/staff-role-expired.render.test.ts` | 0 | 2 | 0 |
| `packages/email/src/watched-lot-reminder.render.test.ts` | 0 | 4 | 0 |
| `packages/email/src/zone-times.render.test.ts` | 2 | 9 | 0 |
| `packages/exports/src/providers/sales.provider.test.ts` | 1 | 0 | 0 |
| `packages/identity-contracts/fixtures/lax-resources.v1.json` | 0 | 3 | 0 |
| `packages/identity-contracts/fixtures/oidc-discovery.v1.json` | 0 | 8 | 0 |
| `packages/identity-contracts/fixtures/registered-clients.v1.json` | 0 | 3 | 0 |
| `packages/identity-contracts/src/account-identity.test.ts` | 3 | 0 | 0 |
| `packages/identity-contracts/src/account-sign-in-methods.test.ts` | 0 | 1 | 0 |
| `packages/identity-contracts/src/auctions-bidder-profile.test.ts` | 0 | 5 | 0 |
| `packages/identity-contracts/src/claims.test.ts` | 0 | 4 | 0 |
| `packages/identity-contracts/src/clients.test.ts` | 2 | 17 | 1 |
| `packages/identity-contracts/src/consumer-contract.test.ts` | 0 | 1 | 0 |
| `packages/identity-contracts/src/discovery.test.ts` | 0 | 11 | 0 |
| `packages/identity-contracts/src/lax-auctions-sign-in.test.ts` | 0 | 0 | 1 |
| `packages/identity-contracts/src/legal-documents.test.ts` | 2 | 0 | 0 |
| `packages/identity-contracts/src/resources.test.ts` | 0 | 7 | 0 |
| `packages/identity-contracts/src/ssf.test.ts` | 0 | 5 | 0 |
| `packages/identity-contracts/src/subject-export.test.ts` | 2 | 0 | 0 |
| `packages/identity-db/src/adapters/drizzle-identity-outbox-publisher.test.ts` | 0 | 0 | 1 |
| `packages/identity-rp/src/authorize-url.test.ts` | 0 | 5 | 0 |
| `packages/identity-rp/src/sign-in-callback-error.test.ts` | 2 | 0 | 0 |
| `packages/lax-ecosystem/src/account-chrome-state.test.ts` | 0 | 7 | 0 |
| `packages/lax-ecosystem/src/family-links.test.ts` | 8 | 7 | 0 |
| `packages/lax-ecosystem/src/lax-account-origin.test.ts` | 0 | 3 | 0 |
| `packages/lax-ecosystem/src/portfolio-fixtures.test-util.ts` | 1 | 0 | 0 |
| `packages/lax-ecosystem/src/portfolio-money.vm.test.ts` | 5 | 0 | 0 |
| `packages/lax-ecosystem/src/product-directory.test.ts` | 0 | 6 | 0 |
| `packages/lax-ecosystem/src/safe-product-url.test.ts` | 0 | 7 | 0 |
| `packages/marketing-events/src/meta-capi-marketing-event.publisher.test.ts` | 0 | 2 | 0 |
| `packages/marketing-ui/src/alerts/alert-link-page.test.tsx` | 1 | 0 | 0 |
| `packages/marketing-ui/src/email-text.test.tsx` | 0 | 10 | 0 |
| `packages/marketing-ui/src/essential-cookies-dialog.test.tsx` | 5 | 0 | 0 |
| `packages/marketing-ui/src/header/marketing-mobile-nav-drawer.test.tsx` | 8 | 4 | 0 |
| `packages/marketing-ui/src/header/marketing-phone-menu.test.tsx` | 4 | 3 | 0 |
| `packages/marketing-ui/src/lax-family-bar.test.tsx` | 26 | 5 | 0 |
| `packages/marketing-ui/src/lax-lockup.test.tsx` | 1 | 0 | 0 |
| `packages/marketing-ui/src/lax-logo.test.tsx` | 1 | 0 | 0 |
| `packages/marketing-ui/src/legal/london-art-exchange/policies.test.ts` | 1 | 1 | 0 |
| `packages/marketing-ui/src/marketing-account-entry.test.tsx` | 14 | 1 | 0 |
| `packages/marketing-ui/src/marketing-artist-card.test.tsx` | 1 | 0 | 0 |
| `packages/marketing-ui/src/marketing-artist-summary.test.tsx` | 2 | 1 | 0 |
| `packages/marketing-ui/src/marketing-artist.test.tsx` | 2 | 0 | 0 |
| `packages/marketing-ui/src/marketing-footer-socials.test.tsx` | 1 | 0 | 0 |
| `packages/marketing-ui/src/marketing-notable-results.test.tsx` | 2 | 0 | 0 |
| `packages/marketing-ui/src/product-doors/marketing-product-doors.test.tsx` | 9 | 0 | 0 |
| `packages/marketing-ui/src/theme/lax-theme.test.ts` | 1 | 0 | 0 |
| `packages/object-storage/src/s3-object-storage.test.ts` | 0 | 4 | 0 |
| `packages/observability/src/sentry-shared.test.ts` | 0 | 6 | 0 |
| `packages/persistence/src/repositories/accounting/accounting-persistence.integration.test.ts` | 1 | 0 | 0 |
| `packages/persistence/src/repositories/artwork-register/artwork-move.integration.test.ts` | 2 | 0 | 0 |
| `packages/persistence/src/repositories/artwork-register/artwork-offer-lock.integration.test.ts` | 6 | 0 | 0 |
| `packages/persistence/src/repositories/artwork-register/artwork-register.integration.test.ts` | 1 | 0 | 0 |
| `packages/persistence/src/repositories/artwork-register/consignor-agreement.integration.test.ts` | 0 | 0 | 1 |
| `packages/persistence/src/repositories/artwork-register/gallery-sale.integration.test.ts` | 3 | 0 | 0 |
| `packages/persistence/src/repositories/artwork-register/register-integrity.integration.test.ts` | 1 | 0 | 0 |
| `packages/persistence/src/repositories/artwork-register/stock-location.integration.test.ts` | 0 | 0 | 1 |
| `packages/persistence/src/repositories/drizzle-atg-sale-link.writer.integration.test.ts` | 0 | 1 | 0 |
| `packages/persistence/src/repositories/drizzle-lax-admin-role-requests.integration.test.ts` | 0 | 0 | 5 |
| `packages/persistence/src/repositories/drizzle-lax-staff-access.integration.test.ts` | 0 | 0 | 4 |
| `packages/persistence/src/repositories/drizzle-notification-preference.account-zone.integration.test.ts` | 1 | 0 | 0 |
| `packages/persistence/src/repositories/zoho-mirror/zoho-mirror-ledger.integration.test.ts` | 3 | 0 | 0 |
| `packages/shop-contracts/src/catalogue-image-url.test.ts` | 0 | 5 | 0 |
| `packages/shop-contracts/src/edition-run-admin.test.ts` | 0 | 0 | 1 |
| `packages/shop-contracts/src/editorial-public.test.ts` | 0 | 1 | 0 |
| `packages/shop-domain/src/delivery-regions.test.ts` | 0 | 1 | 0 |
| `packages/shop-domain/src/edition-facts.test.ts` | 2 | 0 | 0 |
| `packages/shop-domain/src/guest-lead.test.ts` | 1 | 0 | 0 |
| `packages/shop-domain/src/home-features.test.ts` | 2 | 0 | 0 |
| `packages/shop-domain/src/release-alert.test.ts` | 1 | 0 | 0 |
| `packages/shop-domain/src/sales-channel-listing.test.ts` | 7 | 0 | 0 |
| `packages/shop-domain/src/staff-capabilities.test.ts` | 1 | 0 | 0 |
| `packages/shop-domain/src/staff-role-migration.test.ts` | 0 | 0 | 1 |
| `packages/shop-domain/src/zoho-owned-fields.test.ts` | 1 | 0 | 0 |
| `packages/staff-ui/src/display/changes-table.test.tsx` | 2 | 0 | 0 |
| `packages/staff-ui/src/display/text-link.test.tsx` | 2 | 1 | 0 |
| `packages/staff-ui/src/display/where-it-is.test.tsx` | 14 | 0 | 0 |
| `packages/staff-ui/src/display/zoho-kit.test.tsx` | 2 | 0 | 0 |
| `packages/staff-ui/src/forms/entity-picker.test.tsx` | 2 | 0 | 0 |
| `packages/staff-ui/src/lib/staff-layer.test.tsx` | 0 | 0 | 1 |
| `packages/staff-ui/src/shell/product-switcher.test.tsx` | 0 | 0 | 3 |
| `packages/staff-ui/src/shell/staff-shell.test.tsx` | 0 | 0 | 5 |
| `packages/stripe-connect/src/connect-return-url.test.ts` | 0 | 4 | 0 |
| `packages/types/src/admin-routes.lax-admin.test.ts` | 0 | 0 | 1 |
| `packages/types/src/atg.test.ts` | 12 | 1 | 0 |
| `packages/types/src/lax-staff-platforms.test.ts` | 0 | 0 | 3 |
| `packages/types/src/role-policy/lax-admin-role-rules.test.ts` | 0 | 0 | 5 |
| `packages/types/src/role-policy/staff-role-assignment-rules.test.ts` | 0 | 0 | 1 |
| `packages/ui/src/components/ui/dialog.test.tsx` | 1 | 0 | 0 |
| `packages/ui/src/components/ui/label-case-navigation.test.tsx` | 0 | 0 | 1 |
| `packages/ui/src/lax/error-copy.test.ts` | 5 | 0 | 0 |
| `packages/ui/src/lax/global-error-page.test.tsx` | 4 | 0 | 0 |
| `packages/ui/src/lax/hover-press.test.tsx` | 1 | 0 | 0 |
| `packages/ui/src/lax/loading-screens.test.ts` | 3 | 0 | 0 |
| `packages/ui/src/lax/route-error-state.test.tsx` | 3 | 0 | 0 |
| `packages/ui/src/shell/admin-shell.test.tsx` | 0 | 0 | 1 |
| `packages/validators/src/atg-white-label-link.test.ts` | 0 | 25 | 0 |
| `packages/validators/src/private-sale-deal.test.ts` | 4 | 0 | 0 |
| `packages/validators/src/xero.test.ts` | 0 | 3 | 0 |
| `scripts/check-brand-name.test.mjs` | 3 | 1 | 0 |
| `scripts/check-legal-names.test.mjs` | 1 | 0 | 0 |
| `scripts/ci/build-expected-releases.test.mjs` | 0 | 10 | 0 |
| `scripts/ci/home-lighthouse/page-images.test.mjs` | 0 | 3 | 0 |
| `scripts/ci/home-lighthouse/use-fixture-images.test.mjs` | 0 | 3 | 0 |
| `scripts/ci/oidc-authorize-response.test.mjs` | 0 | 9 | 0 |
| `scripts/ci/staging-deploy-smoke.test.mjs` | 0 | 2 | 0 |
| `scripts/ci/verify-account-theme.test.mjs` | 2 | 0 | 0 |
| `scripts/ci/verify-art-theme.test.mjs` | 3 | 0 | 0 |
| `scripts/ci/verify-lax-ecosystem.test.mjs` | 1 | 0 | 0 |
| `scripts/ci/verify-shop-theme.test.mjs` | 1 | 0 | 0 |
| `scripts/ci/verify-status-pill-contrast.test.mjs` | 8 | 0 | 0 |
| `scripts/seo/legacy-thelax.test.mjs` | 1 | 9 | 0 |
| `scripts/staff-legacy-ui-rule.test.mjs` | 0 | 0 | 2 |

## A10. Docs (2259 occurrences, by file)

| File | Copy assertions that change | Addresses and identifiers that stay | Related names |
|---|---:|---:|---:|
| `docs/DESIGN_SYSTEM.md` | 40 | 1 | 2 |
| `docs/architecture/01-overview.md` | 7 | 9 | 0 |
| `docs/architecture/02-decisions.md` | 15 | 21 | 0 |
| `docs/architecture/03-data-model.md` | 2 | 0 | 0 |
| `docs/architecture/04-domain-events.md` | 4 | 0 | 2 |
| `docs/architecture/05-identity-flow.md` | 4 | 11 | 0 |
| `docs/architecture/06-deployment.md` | 4 | 9 | 0 |
| `docs/architecture/07-security-model.md` | 0 | 2 | 0 |
| `docs/architecture/09-lax-identity-boundary.md` | 14 | 29 | 2 |
| `docs/architecture/10-shop-commerce-boundary.md` | 1 | 6 | 0 |
| `docs/architecture/11-lax-ecosystem-boundary.md` | 6 | 0 | 0 |
| `docs/architecture/12-shop-v1-brief-validation.md` | 1 | 3 | 0 |
| `docs/architecture/13-lax-art-and-collector-portfolio.md` | 27 | 10 | 0 |
| `docs/architecture/14-artists-across-lax.md` | 23 | 0 | 2 |
| `docs/architecture/ssf-first-party-profile.md` | 0 | 2 | 0 |
| `docs/archive/runbooks/identity-boundary-cutover.md` | 3 | 18 | 0 |
| `docs/archive/runbooks/identity-shop-staging-evidence.md` | 1 | 1 | 0 |
| `docs/archive/runbooks/identity-staging-extraction-evidence.md` | 0 | 2 | 0 |
| `docs/design/bid-auth-e2e-test-plan.md` | 11 | 41 | 2 |
| `docs/design/bid-home-featuring.md` | 1 | 0 | 0 |
| `docs/design/bid-home-ux.md` | 7 | 0 | 3 |
| `docs/design/bid-production-cutover.md` | 36 | 56 | 54 |
| `docs/design/books-go-live-and-xero-removal.md` | 1 | 0 | 0 |
| `docs/design/buyer-default-and-refunds.md` | 0 | 0 | 4 |
| `docs/design/dashboard-lax-identity.md` | 16 | 0 | 29 |
| `docs/design/decision-pack-2026-11-17.html` | 5 | 0 | 3 |
| `docs/design/decision-pack-2026-11-17.md` | 15 | 0 | 6 |
| `docs/design/id-conventions-outside-catalogue.md` | 0 | 0 | 1 |
| `docs/design/lax-auctions-joined-via.md` | 26 | 3 | 90 |
| `docs/design/mockups/lax-auctions-joined-via/README.md` | 0 | 0 | 8 |
| `docs/design/mockups/lax-auctions-joined-via/index.html` | 4 | 0 | 55 |
| `docs/design/mockups/seller-payout-modes/index.html` | 5 | 0 | 0 |
| `docs/design/mockups/staff-sales-atg/index.html` | 3 | 0 | 5 |
| `docs/design/motion.md` | 21 | 0 | 3 |
| `docs/design/open-edition-collector-share.md` | 0 | 0 | 4 |
| `docs/design/overnight-decision-pack-2026-11-17.md` | 19 | 0 | 0 |
| `docs/design/sale-paddles.md` | 1 | 1 | 0 |
| `docs/design/screenshots/bid-home-notable-results/walk.txt` | 1 | 0 | 0 |
| `docs/design/screenshots/motion-6/README.md` | 7 | 0 | 0 |
| `docs/design/screenshots/motion-7/README.md` | 0 | 0 | 3 |
| `docs/design/screenshots/release-alerts/README.md` | 0 | 0 | 1 |
| `docs/design/screenshots/zi-5-consignor-agreements/README.md` | 0 | 0 | 1 |
| `docs/design/screenshots/zi-5-move-dialog-agreements/README.md` | 4 | 0 | 1 |
| `docs/design/screenshots/zoho-mirror-badge/README.md` | 0 | 0 | 1 |
| `docs/design/seller-payout-modes.md` | 3 | 0 | 1 |
| `docs/design/staff-design-standard.md` | 0 | 0 | 4 |
| `docs/design/staff-gaps-delivery-zoho-alerts.md` | 0 | 0 | 7 |
| `docs/design/staff-sales-atg-state.md` | 14 | 1 | 13 |
| `docs/design/stock-location.md` | 2 | 0 | 6 |
| `docs/design/storage-terms.md` | 1 | 0 | 0 |
| `docs/design/ux-audit-2026-11-18/components-states-words.md` | 198 | 0 | 1 |
| `docs/design/ux-audit-2026-11-18/identity-shell.md` | 124 | 0 | 35 |
| `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` | 128 | 0 | 46 |
| `docs/design/ux-audit-2026-11-18/screenshots/pr1644/README.md` | 2 | 0 | 2 |
| `docs/design/ux-audit-2026-11-18/staff-admins.md` | 5 | 0 | 61 |
| `docs/design/ux-audit-2026-11-18/type-colour-motion.md` | 66 | 0 | 17 |
| `docs/design/zoho-catalogue-master.md` | 28 | 0 | 13 |
| `docs/development.md` | 0 | 2 | 0 |
| `docs/engineering/auth-audit-signed-in-evidence.md` | 0 | 3 | 0 |
| `docs/engineering/ci-timing-baseline.md` | 0 | 1 | 0 |
| `docs/engineering/release-main-parity.md` | 1 | 2 | 9 |
| `docs/engineering/route-js-budgets.md` | 5 | 0 | 0 |
| `docs/integrations/artwork-register-bid-lot-from-entry.md` | 6 | 0 | 2 |
| `docs/integrations/atg.md` | 13 | 40 | 3 |
| `docs/integrations/cloudflare.md` | 7 | 18 | 0 |
| `docs/integrations/digitalocean.md` | 0 | 4 | 0 |
| `docs/integrations/email.md` | 0 | 4 | 0 |
| `docs/integrations/zoho.md` | 53 | 0 | 36 |
| `docs/marketing-design-language.md` | 2 | 0 | 0 |
| `docs/marketing/qr-code-build-vs-provider.md` | 0 | 1 | 0 |
| `docs/marketing/sgtm-setup.md` | 0 | 5 | 0 |
| `docs/marketing/tracking-overview.md` | 5 | 24 | 0 |
| `docs/marketing/utm-attribution.md` | 1 | 0 | 0 |
| `docs/onboarding/04-debugging.md` | 0 | 1 | 0 |
| `docs/onboarding/05-glossary.md` | 0 | 1 | 0 |
| `docs/pr-evidence/shop-art-empty-states/README.md` | 2 | 0 | 0 |
| `docs/privacy/dpia-meta-capi.md` | 0 | 3 | 0 |
| `docs/runbooks/atg-manual-settlement.md` | 0 | 1 | 0 |
| `docs/runbooks/auth-go-live-rollout.md` | 1 | 4 | 0 |
| `docs/runbooks/auth-test-image-cutover.md` | 0 | 2 | 0 |
| `docs/runbooks/bid-hosted-login-parity-audit.md` | 0 | 1 | 0 |
| `docs/runbooks/buyer-default-and-reoffer.md` | 1 | 2 | 0 |
| `docs/runbooks/cloudflare-dns.md` | 3 | 8 | 0 |
| `docs/runbooks/collection-booking.md` | 1 | 1 | 0 |
| `docs/runbooks/consent-gtm-go-live-verification.md` | 1 | 12 | 0 |
| `docs/runbooks/dashboard-audit.md` | 4 | 0 | 0 |
| `docs/runbooks/deletion-request.md` | 5 | 0 | 0 |
| `docs/runbooks/demo-seed.md` | 16 | 1 | 11 |
| `docs/runbooks/deploy-checklist.md` | 2 | 7 | 0 |
| `docs/runbooks/e2e-stabilisation-notes.md` | 0 | 1 | 0 |
| `docs/runbooks/email-deliverability.md` | 4 | 15 | 0 |
| `docs/runbooks/jwks-rotation.md` | 3 | 0 | 0 |
| `docs/runbooks/kyc-veriff-e2e-checklist.md` | 0 | 4 | 0 |
| `docs/runbooks/lax-art-editorial.md` | 7 | 1 | 0 |
| `docs/runbooks/lax-art-production-launch.md` | 20 | 12 | 0 |
| `docs/runbooks/lax-auctions-recording.md` | 1 | 0 | 2 |
| `docs/runbooks/link-lax-art-to-zoho.md` | 9 | 0 | 1 |
| `docs/runbooks/marketing-attribution-rollout.md` | 0 | 2 | 0 |
| `docs/runbooks/mfa-staff-reset.md` | 4 | 0 | 0 |
| `docs/runbooks/monitoring-alerts.md` | 1 | 2 | 0 |
| `docs/runbooks/onboard-lax-platform.md` | 0 | 11 | 0 |
| `docs/runbooks/org-module-launch.md` | 2 | 3 | 0 |
| `docs/runbooks/private-sale-deals.md` | 1 | 0 | 0 |
| `docs/runbooks/prod-terraform-plan.md` | 0 | 1 | 0 |
| `docs/runbooks/sale-paddle-backfill.md` | 0 | 0 | 1 |
| `docs/runbooks/shop-art-audit-findings-2026-10-14.md` | 3 | 11 | 0 |
| `docs/runbooks/shop-live-qa-checklist.md` | 8 | 1 | 0 |
| `docs/runbooks/shop-mvp-spec.md` | 0 | 5 | 0 |
| `docs/runbooks/shop-phase2-4-alerts.md` | 0 | 0 | 1 |
| `docs/runbooks/shop-staff-operations-auction-infra-pr.md` | 0 | 4 | 1 |
| `docs/runbooks/shop-stripe-setup.md` | 3 | 6 | 0 |
| `docs/runbooks/shop-v1-phase-gates.md` | 0 | 4 | 1 |
| `docs/runbooks/silent-sso-rollout.md` | 1 | 5 | 0 |
| `docs/runbooks/spaces-media-loss.md` | 0 | 1 | 0 |
| `docs/runbooks/ssf-stream-operations.md` | 0 | 1 | 0 |
| `docs/runbooks/stripe-connect-go-live.md` | 0 | 2 | 0 |
| `docs/runbooks/subject-data-export.md` | 9 | 0 | 0 |
| `docs/runbooks/test-campaign-ops-pack.md` | 0 | 5 | 0 |
| `docs/runbooks/test-rollout-operator-steps.md` | 1 | 2 | 0 |
| `docs/runbooks/thelax-art-seo-migration.md` | 25 | 20 | 0 |
| `docs/runbooks/thelax-seo-migration.md` | 3 | 3 | 0 |
| `docs/runbooks/xero-stripe-payment-setup.md` | 0 | 7 | 0 |
| `docs/runbooks/zoho-crm-phase0-prerequisites.md` | 1 | 0 | 0 |
| `docs/runbooks/zoho-crm-test-rollout-phases.md` | 3 | 1 | 0 |
| `docs/security/data-deletion.md` | 8 | 0 | 0 |
| `docs/security/secrets-management.md` | 5 | 0 | 0 |
| `docs/security/social-login-setup.md` | 0 | 8 | 0 |
| `docs/ui/art-figma-inventory.md` | 23 | 0 | 0 |
| `docs/ui/favicons.md` | 4 | 0 | 2 |
| `docs/ui/shop-storefront-architecture.md` | 2 | 0 | 0 |
| `docs/ui/staff-route-redesign-matrix.md` | 0 | 3 | 0 |
