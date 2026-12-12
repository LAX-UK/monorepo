# Logos

These are the real files from `packages/branding` (generated from `packages/branding/src/lockup/lockup.ts`), plus lax art's logo exactly as lax art renders it (the `art-live-` files, see below). **Never redraw, recolour, re-space, stretch or rebuild a mark.** Use a file as it is.

A lockup is the LAX mark plus a product tag (a dot and a word at the lower right, on one shared baseline). The gavel inside the A belongs to lax bid only; every other product uses the plain LAX mark.

## Files

Each lockup comes in three versions:

- `name.svg`: for light surfaces (black ink).
- `name-dark.svg`: for dark surfaces (white ink).
- `name-auto.svg`: switches with the operating system's light or dark setting. It ignores a site's own theme switch, and many email clients and image proxies ignore it, so use it only on pages that follow the OS.

| File | What it is | Where it is used |
| --- | --- | --- |
| `lax-mark` | the plain LAX mark | anywhere the family is meant (lax art's phone header uses the same mark in its own colours, `art-live-phone-mark`) |
| `lax-bid-mark`, `lax-bid-mark-dark` | the LAX mark with the gavel in the A | lax bid's header on the narrowest phones |
| `lax-bid` | mark, ".BID" in navy, and the "Auction Xchange®" tagline | lax bid's desktop header |
| `lax-bid-compact` | mark and ".BID" | lax bid from 400px to 1024px; small spaces |
| `lax-shop-exchange` | the London Art Exchange wordmark with ".SHOP" | lax shop's desktop header and footer |
| `lax-shop` | mark and ".SHOP" in aubergine | lax shop on phones and tablets |
| `lax-account` | mark, the "Account Centre®" name and ".ID" in teal | lax account |
| `lax-account-compact` | mark and ".ID" | lax account in small spaces |
| `art-live-wordmark-light`, `-dark`, `-on-photo` | **the lax art logo** from 768px: the LAX mark with "London Art Exchange® Marylebone", in the colours lax art paints it | lax art's header (desktop) and footer |
| `art-live-phone-mark-light`, `-dark`, `-on-photo` | the plain LAX mark in lax art's colours | lax art's header below 768px, with the ".ART" tag beside it |
| `lax-exchange` | the London Art Exchange wordmark (the same drawing as `art-live-wordmark`, in the generic file colours) | the shared wordmark file |
| `lax-logo.svg` | the same file as `lax-exchange.svg`, byte for byte, under the name lax art publishes it (`apps/art/public/brand/lax-logo.svg`) | lax art's structured data and press use |
| `favicon-16x16.png`, `favicon-32x32.png`, `favicon-96x96.png` | browser icons | every product |
| `apple-touch-icon.png`, `android-chrome-192x192.png` | home-screen icons | every product |

The `lax-bid-mark` files are written from the same geometry the code draws (`BID_MARK` in `packages/branding/src/lockup/bid-mark.ts`), with the ink and slash colours of the other mark files; the code draws this mark inline and ships no file of its own.

`favicon.ico` also exists in `packages/branding/public/favicons`; it is not included because `.ico` is not an upload type here.

## Colours inside the marks

- In the generic files the strokes are ink: black (#010101) on light, white (#ffffff) on dark.
- The slash is a fixed mist grey, **#b9bac0**, in every scheme. It is decorative and carries no contrast requirement.
- The tag after the dot takes the product's accent: navy for lax bid, aubergine for lax shop, teal for lax account. lax art has no accent; its wordmark is all ink.
- On the sites the logo is drawn inline and painted by `.lax-logo` (`packages/marketing-ui/src/marketing-header.css`) with the brand's own logo colours, not the page's text ink: obsidian **#000000** in light, light cream **#f2f1df** (`brand-light-cream`) in dark, and the hero foreground over a photograph (**#ffffff**; lax art's dark theme uses **#fafafa**). The `art-live-` files carry those colours; the `-on-photo` files use the light-theme #ffffff.

## The lax art logo is locked

The lax art logo is used exactly as it is live, and has been for years. Never change it, never add a ".ART" suffix to the wordmark, and never use another file in its place. The `art-live-` SVGs are the SVG lax art's `LaxLogo` component renders (rendered from `apps/art/src/components/header/art-lockup.tsx`), with only its `currentColor` replaced by the colour lax art's stylesheet gives it; the drawing is identical, path for path, to `apps/art/public/brand/lax-logo.svg`.

- **768px and wider:** the wordmark, `art-live-wordmark-*.svg`: the LAX mark with "London Art Exchange®" and "Marylebone". 40px tall in the header (`LOCKUP_HEIGHTS.desktopArt`); 60px tall in the footer (`.art-footer__logo`), at every width.
- **Narrower than 768px:** the plain LAX mark, `art-live-phone-mark-*.svg`, 28px tall (`LOCKUP_HEIGHTS.phoneMark`), followed by the text tag **".ART"** (`PHONE_LOCKUP_TAGS.art`) set beside it in type: Outfit, 17px (1.0625rem), weight 600, line height 1, 4px gap, centred on the mark; obsidian on light, light cream on dark, white over a photograph. The tag is hidden below 400px wide, leaving the mark alone. The tag is live text, not part of an image: `art-live-phone-lockup-*.png` are captures of the real markup for reference, not files the site uses.
- The header takes its tone from the page: ink on a plain page, white while it sits over a photograph.

The `lax-art` lockup files in `packages/branding/public/lockups` (a generated lockup that lax account uses in its product list) are **not** the lax art logo and are left out of this folder on purpose, so they are never picked for it.

## Sizes in headers

| Product | Desktop | Phone |
| --- | --- | --- |
| lax bid | `lax-bid`, 40px (1024px and wider) | `lax-bid-compact`, 28px; `lax-bid-mark` below 400px |
| lax shop | `lax-shop-exchange`, 50px | `lax-shop` |
| lax art | `art-live-wordmark`, 40px (768px and wider); 60px in the footer | `art-live-phone-mark` 28px + ".ART" text (tag hidden below 400px) |
| The mark alone | `lax-mark`, 38px | |
