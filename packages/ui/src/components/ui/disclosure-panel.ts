/**
 * What the kit Accordion and Collapsible panels share (docs/design/motion-coverage.md, MC3).
 *
 * - Closed content stays in the page HTML: every panel is rendered by the server with
 *   `hidden="until-found"`, so crawlers read it and the browser's find-in-page can open it. An open
 *   panel is shown by motion.css whatever its attribute says, and once the page is live the attribute
 *   follows the panel's `data-state`: off while open (so tests and assistive tech see an ordinary
 *   open panel), back on when it closes.
 * - When the browser reveals a closed panel it fires `beforematch`; the item's own trigger is then
 *   pressed, so the open state, `aria-expanded` and the chevron agree with what is on screen.
 * - Opening fades the panel in and lifts it 4px (motion.css, `data-lax-motion="disclosure"`).
 *   `data-entered` is set when the panel goes from closed to open, so a panel that is open in the
 *   server HTML never animates on load, and a sibling that was already open does not replay.
 *   Closing is instant: no animation, no transition.
 *
 * A panel that sets `forceMount` itself keeps its own `hidden` and gets none of this.
 */
export function disclosurePanel(own: { forceMount?: boolean | undefined }) {
  return own.forceMount ? {} : DISCLOSURE_PANEL_PROPS;
}

/**
 * React 19 writes `hidden` as a bare boolean attribute and drops the `until-found` keyword. An
 * attribute React does not know is written as given, and HTML lowercases its name, so `HIDDEN`
 * lands in the page as `hidden="until-found"`. Radix also writes its own `hidden` boolean for the
 * same attribute, so hydration is told not to compare it.
 */
const DISCLOSURE_PANEL_PROPS = {
  forceMount: true,
  suppressHydrationWarning: true,
  HIDDEN: "until-found",
  "data-lax-motion": "disclosure",
  ref: (panel: HTMLElement | null) => {
    if (!panel) return;
    const sync = (entering: boolean) => {
      const open = panel.dataset.state === "open";
      panel.toggleAttribute("data-entered", entering && open);
      if (open) panel.removeAttribute("hidden");
      else panel.setAttribute("hidden", "until-found");
    };
    sync(false);
    new MutationObserver(() => sync(true)).observe(panel, {
      attributeFilter: ["data-state"],
    });
    panel.addEventListener("beforematch", () =>
      document.querySelector<HTMLElement>(`[aria-controls=${panel.id}]`)?.click(),
    );
  },
} as const;
