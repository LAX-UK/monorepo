# Artist page picture: portrait, then hero, then a work

The artist page header at 1440px and 375px, light and dark:

- `portrait-*`: an artist with a portrait (unchanged).
- `work-*`: no portrait or hero image, but a public lot image: the work is shown whole on the work mat.
- `initials-*`: no picture at all; the page keeps today's layout with no picture column.

Drawn with the real `ArtistDetailView` and `buildArtistPageVM` over an invented artist and generated
SVG pictures. CSS is `apps/web/src/app/globals.css` compiled with Tailwind 4; Chromium via
Playwright. The site header, footer and fonts are not drawn, so text is in the fallback face.
