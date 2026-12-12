# Screenshots 2026-12-12 (web v2)
Each PR built fresh (killed server, detach checkout, frozen install, rm .next, turbo --force build, start).
Cookie banner appears as an overlay in full-page shots (fixed element).

## #2094 feat/bid-info-pages — SHA 07aef4f63461d4a5ecd5fd75af54f4770659b453
Marker: GET /about does NOT contain 'Last updated 21 April 2026' -> PASS (0 matches)
Variants: light (1440x900), dark (lax_theme=dark, html.dark confirmed), mobile (375x812 light)
- 2094-about-{light,dark,mobile}.png -> http://localhost:3000/about -> 07aef4f -> PASS
- 2094-buy-{light,dark,mobile}.png -> http://localhost:3000/buy -> 07aef4f -> PASS
- 2094-contact-{light,dark,mobile}.png -> http://localhost:3000/contact -> 07aef4f -> PASS
- 2094-faq-{light,dark,mobile}.png -> http://localhost:3000/faq -> 07aef4f -> PASS
- 2094-sell-private-sales-{light,dark,mobile}.png -> http://localhost:3000/sell/private-sales -> 07aef4f -> PASS
- 2094-press-{light,dark,mobile}.png -> http://localhost:3000/press -> 07aef4f -> PASS
