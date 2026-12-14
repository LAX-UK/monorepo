# Artist works section: All tab

The works section of the artist page at 1440px (light and dark) and 375px (light):

- `all-*`: All selected (the default): two lots on sale, then three past results (two sold, one not sold).
- `on-sale-*`: On sale selected.
- `results-*`: Past results selected.
- `all-empty-*`: All selected for an artist with no works (the on-sale empty state).

Drawn with the real `ArtistWorksSection`, `TabNav` and lot cards over an invented artist and generated
SVG pictures, rendered to static HTML with React and shown in Chromium via Playwright. CSS is
`apps/web/src/app/globals.css` compiled with Tailwind 4. The site header, footer and fonts are not drawn.
