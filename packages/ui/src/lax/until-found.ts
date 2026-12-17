/**
 * Closed disclosure answers that page search can reach (kit Accordion, Collapsible, Disclosure).
 *
 * Radix renders a closed panel without its content. These props keep the content in the page HTML
 * inside a panel marked `hidden="until-found"`, so crawlers read it and the browser's find-in-page
 * can open it. Spread them on a Radix `Content` before the caller's own props:
 * `<Content {...untilFound(props)} {...props} />`.
 *
 * - The panel is `hidden="until-found"` in the server HTML. React writes `hidden` as a bare boolean,
 *   so the keyword goes in as `HIDDEN`, which HTML lowercases (React 19 warns about the casing in
 *   development only). In development hydration is told not to compare it.
 * - A panel that is open in the server HTML shows at once (until-found.css shows it in browsers with
 *   and without until-found support, and the ref below removes the attribute when the panel mounts).
 *   A browser without until-found treats `hidden="until-found"` as `hidden`, which is what a closed
 *   panel is today.
 * - The rest (the attribute following `data-state`, `beforematch` pressing the panel's own trigger,
 *   the fade replaying on every open) is in until-found-sync.ts, loaded on demand. It is kept out
 *   of this file because this file is copied into every client chunk that holds an accordion: a
 *   page with several of them paid the full helper once per chunk.
 *
 * A panel that sets `forceMount` itself keeps its own `hidden` and gets none of this.
 */
const PROPS = {
  forceMount: true,
  // Development only: React compares the attribute under its upper-case prop name.
  ...(process.env.NODE_ENV !== "production" && { suppressHydrationWarning: true }),
  HIDDEN: "until-found",
  ref: (panel: HTMLElement | null) => {
    if (!panel) return;
    // A panel that is open in the server HTML shows at once; the rest of the sync loads on demand.
    if (panel.dataset.state === "open") panel.removeAttribute("hidden");
    import("./until-found-sync.js").then((sync) => sync.default(panel));
  },
};

export const untilFound = (own: { forceMount?: boolean | undefined }) =>
  own.forceMount ? {} : PROPS;
