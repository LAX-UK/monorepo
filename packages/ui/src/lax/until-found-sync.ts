/**
 * The live half of until-found.ts, loaded on demand so it is not part of a page's start-up
 * JavaScript (the pages that hold several accordions would otherwise carry one copy per client
 * component). Every panel calls this with itself; the module is fetched once.
 */
export default function sync(panel: HTMLElement) {
  const apply = () => {
    const open = panel.dataset.state === "open";
    if (open) panel.removeAttribute("hidden");
    else panel.setAttribute("hidden", "until-found");
    return open;
  };
  apply();
  new MutationObserver(() => {
    if (apply()) return;
    panel.style.display = "none";
    panel.getClientRects();
    panel.style.display = "";
  }).observe(panel, { attributeFilter: ["data-state"] });
  // The browser fires `beforematch` at a closed panel that holds a find-in-page match: press the
  // panel's own trigger, so the open state, `aria-expanded` and the app's change handlers agree.
  panel.addEventListener("beforematch", () =>
    document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"]`)?.click(),
  );
}
