# lax shop header picture menus: proof shots

The Editions and Artists menus (`apps/shop/src/components/header/shop-menu-asides.tsx`), drawn by
the real `ShopHeaderClient` with the real aside builders and sample tiles (made-up artists and
categories; the pictures are generated placeholder images). Plan:
`docs/design/header-picture-menus.md` section 7, item 6.

Regenerate: `LAX_SHOTS_CHROMIUM=<chromium> node scripts/dev/shop-menu-shots.mjs`
(after `pnpm install` and a build of the workspace packages the shop imports).

Desktop files are `<menu>-<scene>-<width>-<theme>.png` with menu `editions` or `artists`, width
1024 or 1440, theme `light` or `dark`. The row shows 4 tiles at 1024 and 6 at 1440.

| Scene | What it shows |
| --- | --- |
| `pictures` | Every tile has its picture (covers and portraits fill the frame; a work sits on the mat) |
| `missing` | One tile has no picture (hatch with "Category", or initials) and one whose picture fails to load |
| `empty` | No tiles for the menu, so the panel stays the plain list |

Phone drawer: `drawer-375-light.png` and `drawer-375-dark.png` (names only, no pictures).

26 files in all: 24 desktop and 2 drawer.
