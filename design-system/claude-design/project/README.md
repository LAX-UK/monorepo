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
- A destructive action is `lax-danger-solid` with `lax-on-danger` text; its quieter form is an outline.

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

- Corners: `lax-radius-badge` 4px, `lax-radius-control` 6px, `lax-radius-menu` 8px, `lax-radius-card` 12px, `lax-radius-pill` for pills.
- Shadows: `lax-shadow-xs` for a resting raised element, `lax-shadow-md` for menus and popovers, `lax-shadow-lg` for dialogs and drawers. Each has a light and a dark value.
- Spacing runs on a 4px base: `spacing-0.5` (2px) up to `spacing-12` (48px).
- Layers stack in a fixed order: `lax-z-base`, `lax-z-raised`, `lax-z-sticky`, `lax-z-chrome`, `lax-z-overlay`, `lax-z-floating`, `lax-z-toast`.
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

- **Desktop:** the London Art Exchange wordmark (`lax-exchange.svg`, also published as `lax-logo.svg`).
- **Phones:** the LAX mark (`lax-mark.svg`) with a ".ART" text tag beside it.

See `assets/Logos/README.md` for which file to use where.

## Public parts are being rebuilt

This first pass covers the tokens and the shared kit. The public products' larger parts (headers, the bottom tab bar, cards, the cover hero, footers, lot and artwork pages) are reference patterns that are **being rebuilt** and come in a second pass. Do not copy them from screenshots in the meantime.

## Components

50 components are live: each preview mounts the real kit component from `components/bundle.js` and shows every state side by side, with switches for light/dark and client/staff density. One, `GlobalErrorPage`, is a static rendition because it draws a whole HTML document of its own (see its README).

Notes for using the previews:

- `LAX.toast` (the toast function) and `LAX.icons` (a handful of lucide icons) are on `window.LAX` for the previews only; they are not part of the kit's API.
- Hover, pressed and focus states are shown at rest with a preview-only `data-force` attribute. Real pages never use it.

## Not synced

Left out on purpose:

- The old component layer (`packages/ui/src/components/ui/*`) and its Material-style names (`surface-container-*`, `on-surface`), the shadcn aliases (`--primary`, `--ring`, `--muted`), the oklch status set, the brand ramp `brand-100` to `brand-900`, the primitives `brand-ink` (#191919) and `brand-light-gray` (#b8b9c0), which the kit does not use, the old accent names `brand-midnight` and `brand-midnight-on-dark` (aliases of `brand-accent-bid` and `brand-accent-bid-on-dark`), the duplicate `status-*-ink` colours, build-only aliases, and the email tokens.
- `brand-work-lift-on-dark`: it is a CSS filter, not a box shadow.
- `--text-display-sm`, `--text-display-hero` and `--text-display-kpi`: page-specific sizes, not system styles.
- Hover and pressed colours that the code mixes at runtime (`color-mix()`) for the ink and lax account buttons, and `--lax-plate-ink`: they have no fixed value to store. The components draw them correctly.
- Staff layout widths and field widths.
- Display sizes are fluid in the code (`clamp()`); they are stored at their two ends, desktop (1440) and phone (375).
- Motion durations and easings are not a token family here; they are listed in `Motion.md`.

Coming in pass 2:

- Public patterns: headers and the bottom tab bar, lot and artwork cards, the cover hero, sale and lot pages, the footer.
- Marketing components from `@auction/marketing-ui` (`LaxLockup`, `LaxLogo`, `LaxMark`, the marketing icon wrappers).
- Staff page patterns from `@auction/staff-ui` (list shell, record page, sidebar).

## Source

- Repository: LAX-UK/monorepo, `main` at `fb951cbe344229459b98c27d3143e54168cd68bf`, with these approved open changes applied on top: #2024 (`b3554a15117472fa44a345629483ead473e2c732`, display type), #2028 (`e12ae41d29d0b9c257da61880fd0b444687856d9`, radius), #2030 (`cb6ea47b2d626be4e7e296b507d8018f9cb7c157`, buttons and links), #2035 (`0278aa4e23dfd1583b8a37704bc89b3a623eda3a`, accent tokens), #2037 (`79b2c1a991a73feb47e0e7e2179fdea94a345a83`, breakpoint and layer tokens).
- Tokens: `packages/branding/public/brand-primitives.css`, `packages/branding/public/lax-system.css`, `packages/branding/public/lax-radius.css`, `packages/ui/src/lax/theme.css`.
- Components: `packages/ui/src/lax`.
- Fonts: Montserrat and Outfit, variable weight 100 to 900, latin subset, under the SIL Open Font License (`licenses/`).
- Synced 11 December 2026.
