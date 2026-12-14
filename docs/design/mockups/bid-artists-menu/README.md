# lax bid Artists menu: mockups

These are static mockups for `docs/design/bid-artists-menu.md`. They are illustrative only: the shared components are the source of truth.

**Tokens and fonts.**

- Tokens are linked from `packages/branding/public/lax-system.css` and `brand-primitives.css`.
- The lax bid theme values the header uses (surface, nav border, nav text, placeholder and work mat) are copied from `apps/web/src/app/globals.css` and `apps/web/src/styles/tokens-dark.css`, keeping their names.
- Outfit and Montserrat load from `packages/branding/fonts`.
- The lockups are the real files in `packages/branding/public/lockups`.

**Invented content.** Every name and picture is invented. The pictures in `img/` are simple drawings.

**How the PNGs were made.** `index.html` builds every frame. Each PNG below is one frame, captured by id in Playwright Chromium at device scale 1. The render check confirmed:

- Outfit and Montserrat were loaded;
- no image was broken;
- the page has no horizontal scroll at 1440, 1280, 1024 or 375 px. Wide frames scroll inside their own box.

| File | Frame |
|---|---|
| `current-1440-light.png`, `current-1440-dark.png` | Today: six names and seven browse links in one list under the trigger |
| `proposed-1440-light.png`, `proposed-1440-dark.png` | Proposed: Browse links, then six tiles (portrait, four works on the mat, one hatched placeholder) |
| `proposed-1280-light.png` | Proposed at 1280: five tiles |
| `proposed-1024-light.png`, `proposed-1024-dark.png` | Proposed at 1024: four tiles |
| `proposed-loading-1440-light.png` | First open: pictures still arriving (one already in; the artist with no picture shows initials at once) |
| `proposed-few-1440-light.png` | Two to show |
| `none-1440-light.png` | None to show, error or timeout: today's link list without names |
| `proposed-long-1440-dark.png` | A long name over two lines, and a picture that failed to load |
| `proposed-focus-1440-light.png`, `proposed-focus-1440-dark.png` | Keyboard focus on a tile, pointer over another |
| `optionA-1440-light.png` | Alternative A: lax art's names-plus-one-picture pattern beside the Browse links |
| `art-1440-light.png` | lax art today, drawn from the code (the test site is behind sign-in) |
| `drawer-current-375-*.png`, `drawer-proposed-375-*.png` | Phone drawer, today and proposed, light and dark |
