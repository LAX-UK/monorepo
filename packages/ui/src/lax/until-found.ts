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
 * - Once the page is live the attribute follows the panel's `data-state`: off while open (so an
 *   open panel is an ordinary panel to assistive tech and tests), on when it closes. Until then
 *   until-found.css shows a panel that is open in the server HTML, in browsers with and without
 *   until-found support. A browser without it treats `hidden="until-found"` as `hidden`, which is
 *   what a closed panel is today.
 * - When the browser opens a panel because it holds a find-in-page match it fires `beforematch`;
 *   the panel's own trigger is pressed, so the open state, `aria-expanded`, the chevron and
 *   `onValueChange` / `onOpenChange` all see the open. The listener is on the panel, so a second
 *   copy of this module in another chunk cannot press the trigger twice.
 * - Radix used to mount the content when a panel opened, which is what plays the fade (motion.css,
 *   `@starting-style`). Content that stays mounted would fade only the first time, so closing
 *   drops the panel's computed style once (display none for one style recalculation) and the next
 *   open starts again from the starting style. Nothing else about the fade changes.
 * - It is static, not a dynamic import: an on-demand chunk adds an entry to every route's webpack
 *   runtime (measured +15 B on Home), and Home must not change.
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
    const sync = () => {
      const open = panel.dataset.state === "open";
      if (open) panel.removeAttribute("hidden");
      else panel.setAttribute("hidden", "until-found");
      return open;
    };
    sync();
    new MutationObserver(() => {
      if (sync()) return;
      panel.style.display = "none";
      panel.getClientRects();
      panel.style.display = "";
    }).observe(panel, { attributeFilter: ["data-state"] });
    panel.addEventListener("beforematch", () =>
      document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"]`)?.click(),
    );
  },
};

export const untilFound = (own: { forceMount?: boolean | undefined }) =>
  own.forceMount ? {} : PROPS;
