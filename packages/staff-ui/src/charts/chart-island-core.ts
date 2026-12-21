/**
 * The one client script behind every chart: crosshair and tooltip on hover and keyboard focus,
 * arrow keys, the phone readout and the table toggle. Charts are drawn on the server; this only
 * reads what they carry in data attributes. Keep it small (3 kB gzipped at most) and free of
 * dependencies: `chart-island.test.ts` measures it.
 *
 * Markup contract, all inside an element marked `data-chart`:
 *   [data-chart-plot]      focusable group; data-xs = JSON x shares 0..1, data-ys = JSON y
 *                          shares 0..1 (optional), data-tips = JSON array of tooltip lines
 *   [data-chart-cross]     the vertical crosshair (optional)
 *   [data-chart-dot]       the marker on the line (optional)
 *   [data-chart-tip]       the tooltip, aria-live polite
 *   [data-chart-readout]   the phone readout; its two children are the heading and the value
 *   [data-i="n"]           a column or bar, marked data-on while its point is shown
 *   [data-chart-toggle]    the table button; [data-chart-view="chart"|"table"] are the two views
 */

type PlotData = { xs: number[]; ys: number[]; tips: string[][] };

/** The parsed data with the raw attribute strings it came from, so a change is noticed. */
type Cached = { raw: string; data: PlotData };

const OFFSET = 12;

/** Documents that already carry the listeners: a second mount must not bind them again. */
const bound = new WeakMap<Document, { count: number; detach: () => void }>();

/**
 * Bind the chart listeners to the document. Safe to call twice (two islands on one page, a
 * remount in development): the listeners are added once and removed when the last caller
 * detaches.
 */
export function attachCharts(doc: Document = document): () => void {
  const existing = bound.get(doc);
  if (existing) {
    existing.count += 1;
    return release(doc);
  }
  const entry = { count: 1, detach: bind(doc) };
  bound.set(doc, entry);
  return release(doc);
}

function release(doc: Document): () => void {
  let released = false;
  return () => {
    const entry = bound.get(doc);
    if (released || !entry) return;
    released = true;
    entry.count -= 1;
    if (entry.count <= 0) {
      bound.delete(doc);
      entry.detach();
    }
  };
}

function bind(doc: Document): () => void {
  const cache = new WeakMap<Element, Cached>();
  const current = new Map<Element, number>();

  const plotOf = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>("[data-chart-plot]") : null;

  const read = (plot: HTMLElement): PlotData => {
    const attr = (name: string) => plot.getAttribute(name) || "[]";
    const raw = [attr("data-xs"), attr("data-ys"), attr("data-tips")];
    const key = raw.join("\u0000");
    let entry = cache.get(plot);
    if (!entry || entry.raw !== key) {
      // The period switched under us: parse again and forget which point was shown.
      const [xs = "[]", ys = "[]", tips = "[]"] = raw;
      entry = {
        raw: key,
        data: { xs: JSON.parse(xs), ys: JSON.parse(ys), tips: JSON.parse(tips) },
      };
      cache.set(plot, entry);
      current.delete(plot);
    }
    return entry.data;
  };

  const lines = (parent: Element, tip: string[]) => {
    parent.replaceChildren(
      ...tip.map((line) => {
        const row = doc.createElement("div");
        // Odd pieces are "visible\u0002spoken": sighted people see the first, readers hear the second.
        line.split("\u0001").forEach((part, n) => {
          if (n % 2) {
            const [visible = "", words = ""] = part.split("\u0002");
            const shown = doc.createElement("span");
            shown.setAttribute("aria-hidden", "true");
            shown.textContent = visible;
            const said = doc.createElement("span");
            said.className = "sr-only";
            said.textContent = words;
            row.append(shown, said);
          } else if (part) row.append(part);
        });
        return row;
      }),
    );
  };

  const show = (plot: HTMLElement, index: number) => {
    const { xs, ys, tips } = read(plot);
    const i = Math.max(0, Math.min(xs.length - 1, index));
    const tip = tips[i];
    const x = xs[i];
    if (!tip || x === undefined) return;
    // Pointer moves fire many times a frame: rebuilding the polite tooltip for the same point
    // would make a screen reader repeat it.
    if (current.get(plot) === i) return;
    current.set(plot, i);
    const root = plot.closest("[data-chart]") ?? plot;
    const width = plot.clientWidth;
    const left = x * width;
    const cross = plot.querySelector<HTMLElement>("[data-chart-cross]");
    if (cross) {
      cross.hidden = false;
      cross.style.left = `${left}px`;
    }
    const dot = plot.querySelector<HTMLElement>("[data-chart-dot]");
    const y = ys[i];
    if (dot && y !== undefined) {
      dot.hidden = false;
      dot.style.left = `${left}px`;
      dot.style.top = `${(1 - y) * 100}%`;
    }
    plot.querySelector("[data-on]")?.removeAttribute("data-on");
    plot.querySelector(`[data-i="${i}"]`)?.setAttribute("data-on", "");
    const box = plot.querySelector<HTMLElement>("[data-chart-tip]");
    if (box) {
      lines(box, tip);
      box.hidden = false;
      // Beside the crosshair, on the side with room; the data is never under it.
      const room = width - left - OFFSET > box.offsetWidth;
      box.style.left = `${room ? left + OFFSET : Math.max(0, left - OFFSET - box.offsetWidth)}px`;
    }
    const readout = root.querySelector("[data-chart-readout]");
    if (readout) {
      const [heading = "", value = ""] = tip.map((line) =>
        line
          .split("\u0001")
          .map((part, n) => (n % 2 ? part.split("\u0002")[0] : part))
          .join(""),
      );
      const [first, second] = readout.children;
      if (first) first.textContent = heading;
      if (second) second.textContent = value;
    }
  };

  const hide = (plot: HTMLElement) => {
    current.delete(plot);
    for (const part of plot.querySelectorAll<HTMLElement>(
      "[data-chart-cross],[data-chart-dot],[data-chart-tip]",
    )) {
      part.hidden = true;
    }
    plot.querySelector("[data-on]")?.removeAttribute("data-on");
  };

  const nearest = (plot: HTMLElement, clientX: number) => {
    const { xs } = read(plot);
    const rect = plot.getBoundingClientRect();
    const share = rect.width ? (clientX - rect.left) / rect.width : 0;
    let best = 0;
    xs.forEach((x, i) => {
      if (Math.abs(x - share) < Math.abs((xs[best] ?? 0) - share)) best = i;
    });
    return best;
  };

  const onMove = (event: Event) => {
    const plot = plotOf(event.target);
    if (plot) show(plot, nearest(plot, (event as PointerEvent).clientX));
  };

  const onOut = (event: Event) => {
    const plot = plotOf(event.target);
    const to = (event as PointerEvent).relatedTarget;
    if (plot && !(to instanceof Node && plot.contains(to)) && plot !== doc.activeElement) {
      hide(plot);
    }
  };

  const onFocus = (event: Event) => {
    const plot = plotOf(event.target);
    if (plot && event.target === plot && !current.has(plot)) {
      show(plot, read(plot).xs.length - 1);
    }
  };

  const onBlur = (event: Event) => {
    const plot = plotOf(event.target);
    if (plot && event.target === plot) hide(plot);
  };

  const onKey = (event: Event) => {
    const { key } = event as KeyboardEvent;
    const plot = plotOf(event.target);
    if (!plot || event.target !== plot) return;
    const last = read(plot).xs.length - 1;
    const at = current.get(plot) ?? last;
    const next =
      key === "ArrowRight"
        ? at + 1
        : key === "ArrowLeft"
          ? at - 1
          : key === "Home"
            ? 0
            : key === "End"
              ? last
              : null;
    if (key === "Escape") hide(plot);
    else if (next !== null) {
      event.preventDefault();
      show(plot, next);
    }
  };

  const onClick = (event: Event) => {
    const button = (event.target as Element | null)?.closest?.<HTMLElement>("[data-chart-toggle]");
    const root = button?.closest("[data-chart]");
    if (!button || !root) return;
    const table = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(table));
    const label = button.querySelector("[data-chart-toggle-label]");
    if (label) label.textContent = table ? "Show as chart" : "Show as table";
    for (const view of root.querySelectorAll<HTMLElement>("[data-chart-view]")) {
      view.hidden = (view.dataset.chartView === "table") !== table;
    }
  };

  const events: Array<[string, (event: Event) => void]> = [
    ["pointermove", onMove],
    ["pointerdown", onMove],
    ["pointerout", onOut],
    ["focusin", onFocus],
    ["focusout", onBlur],
    ["keydown", onKey],
    ["click", onClick],
  ];
  for (const [name, handler] of events) doc.addEventListener(name, handler);
  return () => {
    for (const [name, handler] of events) doc.removeEventListener(name, handler);
  };
}
