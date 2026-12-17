# until-found panels

Closed `Accordion`, `Collapsible` and `Disclosure*` panels keep their content in the page HTML as
`hidden="until-found"`, so crawlers see it and find-in-page opens the panel that holds a match.

- Server HTML: `forceMount` plus the `HIDDEN="until-found"` prop (React writes `hidden` as a bare
  boolean; HTML lowercases the attribute name). `until-found.css` shows a panel that is open in the
  server HTML until the page is live.
- Live: one page-wide `MutationObserver` on `data-state` keeps the attribute in step (open removes
  it, closed sets `until-found` and drops the panel's style once so the MC3 fade replays), and one
  capture-phase `beforematch` listener on `window` presses the panel's own trigger
  (`aria-controls`). `beforematch` does not bubble, so capture is required. Both are installed once
  per page (`window.__uf`) from an effect, so there is no per-panel ref: a caller `ref` is never
  replaced, and StrictMode double effects cannot register a second listener.
- The helper block is repeated in `accordion.tsx`, `collapsible.tsx` and `lax/disclosure.tsx` (a
  test keeps them equal). A module of its own is copied into every client chunk that uses it, and
  webpack splits code shared by two pages into a new chunk once it passes 20 KB, which cost some
  routes more than the helper itself.
