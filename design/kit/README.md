# LAX design system

LAX is one family of products: lax bid (auctions), lax shop (editions and prints), lax art (the gallery and its originals), lax account (sign-in and the client's own records), and the two staff tools, LAX Admin and Bid admin. They are different products that clearly belong together, the way Apple's apps do: one palette, two typefaces, one set of controls, and a single accent colour that tells you which product you are in.

This system holds the tokens and the shared React kit (`@auction/ui/lax`) that every product draws its controls from. Values come straight from the code; nothing here is invented.

## The rules

### One family

- One set of neutrals and status colours for every product: the `lax-*` colour tokens (`lax-canvas`, `lax-page`, `lax-surface`, `lax-fg`, `lax-muted`, `lax-line`, and the rest).
- Two typefaces and no others: **Montserrat** for titles (the `Display` text styles) and **Outfit** for everything else (the `Interface` text styles). A design that calls for another face is built with these two.
- One control set. Buttons, fields, menus, dialogs and badges look the same in every product; only the density changes.

### One accent per product

Each product owns exactly one accent, and no other product may use it.

| Product | Accent | Token (light / dark surfaces) |
| --- | --- | --- |
| lax bid | Midnight navy | `brand-accent-bid` / `brand-accent-bid-on-dark` |
| lax shop | Aubergine | `brand-accent-shop` / `brand-accent-shop-on-dark` |
| lax account | Deep teal | `brand-accent-account` / `brand-accent-account-on-dark`; its primary button on dark uses `brand-accent-account-cta-on-dark` |
| lax art | No accent: ink | `lax-ink` |

- Navy appears in lax bid only. Aubergine appears in lax shop only. Teal appears in lax account only.
- An accent marks identity: the product's tag in its lockup, and in a few agreed places its own highlights (lax account: its primary button and focus ring). It never carries meaning.
- **Teal never means success.** Success is always the green status set (`lax-success-bg`, `lax-success-fg`, `lax-success-dot`).
- Status colours never change per product.

### Product names

- In text, products are named in lower case: **lax bid, lax shop, lax art, lax account**. This holds at the start of a sentence, in headings, buttons, tab titles and accessible names.
- Never as a domain ("lax.bid", "lax.art") and never in the accent colour: a product name takes the colour and weight of the sentence around it.
- Logos, lockups and registered company names keep their own form.

### Two densities, one system

The same components serve clients and staff. The density is set once on a region with `data-lax-density`.

| | Client (public products, lax account, client workspace) | Staff (LAX Admin, Bid admin) |
| --- | --- | --- |
| Body text | `density-client-text` 14px | `density-staff-text` 13px |
| Control height | `density-client-control` 36px; `density-client-control-touch` 44px on phones and touch screens | `density-staff-control` 32px |
| Table row | `density-client-row` 64px | `density-staff-row` 36px |

Control heights come from the size scale: `lax-control-xs` 24px, `lax-control-sm` 32px, `lax-control-md` 36px, `lax-control-lg` 44px.

### Buttons

- The main button is ink: `lax-ink` with `lax-on-ink` text in the kit (the staff tools: a white label on light).
- On the public products the ink button's label is light cream `brand-light-cream` (#f2f1df) on obsidian `brand-obsidian`; in dark mode it is obsidian on paper `brand-paper`.
- **Secondary** is an outline: a `lax-control-edge` border, no fill, no shadow, `lax-fg` label at weight 600. **Danger-secondary** is the same outline in `lax-danger`, for a destructive action that opens a confirm.
- The final destructive confirm is **danger**: `lax-danger-solid` with `lax-on-danger` text.
- **Link** is a text action: an underlined 14px label with no box, still 44px to touch on a coarse pointer.
- Disabled buttons use `lax-disabled-fg`, with a `lax-line` fill (filled variants) or edge (outlined variants).
- Stand-alone text links (`TextLink`) are ink and underlined; a long label wraps anywhere rather than overflowing, and its icon stays beside it.

### Status

- **StatusBadge is the only status chip.** Every status, everywhere, is a StatusBadge with one of its tones (neutral, info, accepted, success, warning, danger, live), drawn from the `lax-<tone>-bg`, `lax-<tone>-fg` and `lax-<tone>-dot` tokens.
- A status never relies on colour alone: each badge draws a shape before its label (ring for not started, dot for in progress, check for done, alert for blocked).
- `live` is the neutral badge with the pulsing live dot (`lax-live-dot`): something happening now is a state, not an alarm. Red stays for outbid and overdue.
- **Roles are neutral.** A person's role or permission is never coloured as a status; it uses the neutral tone or plain text.

### Forms

- A form with **one field** shows its error inline, under the field, and nothing else.
- A form with **two or more fields** shows an error summary at the top (the `ErrorSummary` component, which takes focus) and the same messages inline under each field.
- Validate on submit; after a failed submit, a field's error clears as soon as it is fixed.
- The error text uses `lax-danger`; the field edge turns `lax-danger` with `aria-invalid`.
- See `Words.md` for the wording.

### Disabled

Disabled is **never an opacity fade**. A disabled control uses its own colours: `lax-disabled-bg`, `lax-disabled-fg` and `lax-disabled-border`. The disabled foreground is set at 3:1 on purpose, so it reads as unavailable but stays legible.

### Focus

Focus is a **2px ring in the text colour, offset 2px**: `lax-focus` (the same value as `lax-fg`) at `lax-focus-width`, with `lax-focus-offset`. It shows on keyboard focus only (`:focus-visible`), it is never animated, and it is never removed. Inside tight spaces (rows, cells) the ring sits inset by the same offset. lax account maps its focus ring to its teal.

### Shape, depth and layers

- Corners: `lax-radius-badge` 4px, `lax-radius-control` 6px, `lax-radius-menu` 8px, `lax-radius-card` 12px, `lax-radius-pill` for pills. One preset (`lax-radius.css`) makes every app's `rounded`, `rounded-xs`, `rounded-sm` and `rounded-md` the control corner, and `rounded-lg`, `rounded-xl` and `rounded-2xl` the card corner; an app never sets its own radius.
- Shadows: `lax-shadow-xs` for a resting raised element, `lax-shadow-md` for menus and popovers, `lax-shadow-lg` for dialogs and drawers. Each has a light and a dark value.
- Spacing runs on a 4px base: `spacing-0.5` (2px) up to `spacing-12` (48px).
- Layers stack in a fixed order: `lax-z-base` 0, `lax-z-raised` 10, `lax-z-sticky` 40, `lax-z-chrome` 50, `lax-z-overlay` 60, `lax-z-floating` 70, `lax-z-toast` 80. `lax-z-toast` is the layer for toasts, but the toast host (sonner) still uses its own default z-index today. The skip link (100) and the impersonation banner (200) sit outside the scale on purpose.
- Breakpoints: `lax-bp-sm` 40rem, `lax-bp-md` 48rem, `lax-bp-lg` 64rem, `lax-bp-xl` 80rem.

### Icons

Lucide icons at a 1.75 stroke, 16px inside controls. Details in `assets/Icons/README.md`.

### Motion

Motion uses the motion tokens only and moves transform and opacity only. Under reduced motion, every movement stops and short fades stay. Details in `Motion.md`.

### Accessibility

Text reaches 4.5:1 and control edges, focus rings and icons reach 3:1 in both themes. Targets are 44px on touch screens and on client phones. Details in `Accessibility.md`.

## Brand primitives with fixed rules

- **Gold** (`brand-accent-gold`, #d4af37) is a brand primitive for print and documents only. It is never a UI colour: it fails contrast as text on white (2.1:1).
- **Paper** (`brand-paper` / `brand-paper-on-dark`, exposed to the kit as `lax-paper`) is the warm ground behind artworks and editorial pages.
- **Field edge** (`brand-field-edge` / `brand-field-edge-on-dark`) is the edge of marketing form fields; the kit's own fields use `lax-control-edge`.

## Logos

The real files are in `assets/Logos`. Never redraw, recolour, re-space or rebuild a mark. The lax art logo is locked exactly as it is live:

- **768px and wider:** the wordmark, the LAX mark with "London Art Exchange®" and "Marylebone" (`art-live-wordmark-light.svg`, `-dark`, `-on-photo`), 40px tall in the header and 60px in the footer.
- **Narrower than 768px:** the LAX mark (`art-live-phone-mark-*.svg`), 28px tall, with a ".ART" text tag beside it in Outfit 17px semibold; the tag is hidden below 400px.
- The logo paints in the brand's logo colours, not the text ink: obsidian #000000 in light, light cream #f2f1df in dark, white over a photograph.

See `assets/Logos/README.md` for which file to use where.

## Patterns

The **Patterns** group holds the family-wide page parts of the public products, from `@auction/marketing-ui`: the site header (desktop and phone), the bottom tab bar, the full and compact footers, the page title and its looks, and the card family (card shell, card row, work card, artist card, editorial card and feature card). Each has a README with when to use it, its props, and do's and don'ts.

These parts import Next.js, so they are not in `components/bundle.js`. Each preview is a **static rendition**: the real component's markup, rendered on the server with React 19 and small stand-ins for the Next.js link, image and navigation modules, styled with CSS compiled from lax art's stylesheet. lax art has no accent, so the patterns show in the family's neutral form; on lax bid, lax shop and lax account the product accent replaces ink where a pattern uses the product accent. Open menus, search and the phone menu are interactive and are not shown. Demo content is neutral (example.com links, demo names, simple geometric pictures), and lot-style cards mix departments, because lax bid sells far more than art.

The pages built from these parts (the cover hero, sale and lot pages, artwork pages) are **being rebuilt**. Do not copy them from screenshots in the meantime.

## Components

The kit has 50 live components: each preview mounts the real kit component from `components/bundle.js` and shows every state side by side, with switches for light/dark and client/staff density. One, `GlobalErrorPage`, is a static rendition because it draws a whole HTML document of its own (see its README).

Notes for using the previews:

- `LAX.toast` (the toast function) and `LAX.icons` (a handful of lucide icons) are on `window.LAX` for the previews only; they are not part of the kit's API.
- Hover, pressed and focus states are shown at rest with a preview-only `data-force` attribute. Real pages never use it.

## Not synced

Left out on purpose:

- The old component layer (`packages/ui/src/components/ui/*`) and its Material-style names (`surface-container-*`, `on-surface`), the shadcn aliases (`--primary`, `--ring`, `--muted`), the oklch status set, the brand ramp `brand-100` to `brand-900`, the primitives `brand-ink` (#191919) and `brand-light-gray` (#b8b9c0), which the kit does not use, the old accent names `brand-midnight` and `brand-midnight-on-dark` (aliases of `brand-accent-bid` and `brand-accent-bid-on-dark`), the duplicate `status-*-ink` colours, build-only aliases, and the email tokens. The pattern previews still use some of these app names (`on-surface`, `surface-container-*`): each carries its own compiled CSS with the values it needs, so they are not tokens here.
- `brand-work-lift-on-dark`: it is a CSS filter, not a box shadow.
- `--text-display-sm`, `--text-display-hero` and `--text-display-kpi`: page-specific sizes, not system styles.
- Hover and pressed colours that the code mixes at runtime (`color-mix()`) for the ink and lax account buttons, and `--lax-plate-ink`: they have no fixed value to store. The components draw them correctly.
- Staff layout widths and field widths.
- Display sizes are fluid in the code (`clamp()`); they are stored at their two ends, desktop (1440) and phone (375).
- Motion durations and easings are not a token family here; they are listed in `Motion.md`.

- `FullScreenDialog` (`packages/ui/src/lax/full-screen-dialog.tsx`): it is new on `main` and exported from its own path, not from the kit's index, so it is not in the bundle yet.
- The marketing components `LaxLockup`, `LaxLogo` and `LaxMark` as components: use the files in `assets/Logos`.
- Staff page patterns from `@auction/staff-ui` (list shell, record page, sidebar).

## Source

- Repository: LAX-UK/monorepo, `main` at `2bc8653e90a618119988a3113f8c0ed279d1f8ea`.
- Tokens: `packages/branding/public/brand-primitives.css`, `packages/branding/public/lax-system.css`, `packages/branding/public/lax-radius.css`, `packages/ui/src/lax/theme.css`. Breakpoints and layers are read from `LAX_BREAKPOINTS` and `LAX_LAYERS`, radius roles from `LAX_RADIUS` and display sizes from `DISPLAY_TYPE_SCALE` (`packages/branding/src`), each checked against the CSS.
- Components: `packages/ui/src/lax`.
- Patterns: `packages/marketing-ui/src`, styled with `apps/art/src/app/base.css`.
- lax art logo: `apps/art/src/components/header/art-lockup.tsx`, `apps/art/src/components/layout/art-footer.tsx`, `apps/art/src/app/footer.css`.
- Fonts: Montserrat and Outfit, variable weight 100 to 900, latin subset, under the SIL Open Font License (`licenses/`).
- Synced 11 December 2026.
