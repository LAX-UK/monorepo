/**
 * The few numbers every chart needs: a round top for the scale, which labels to draw on the x
 * axis, and where a point sits as a share of the plot. Charts are drawn in percentages of the
 * plot box, so the server markup is the same at every width.
 */

/** A scale top at or above `max` that halves into a round middle gridline. */
export function niceMax(max: number, { integer = false }: { integer?: boolean } = {}): number {
  if (!Number.isFinite(max) || max <= 0) return integer ? 2 : 1;
  const exponent = Math.floor(Math.log10(max));
  const base = 10 ** exponent;
  const steps = integer && exponent < 1 ? [2, 4, 6, 8, 10] : [1, 2, 3, 4, 5, 6, 8, 10];
  const unit = integer && exponent < 1 ? 1 : base;
  for (const step of steps) {
    if (step * unit >= max) return step * unit;
  }
  return 10 * base;
}

/** `share` of 0..1 as a CSS percentage with at most two decimals. */
export function pct(share: number): string {
  return `${Number((share * 100).toFixed(2))}%`;
}

/** The x position of point `index` of `count`, 0..1, the first at the left edge and the last at the right. */
export function lineShare(index: number, count: number): number {
  return count <= 1 ? 0 : index / (count - 1);
}

/** The centre of column `index` of `count`, 0..1. */
export function columnShare(index: number, count: number): number {
  return count <= 0 ? 0 : (index + 0.5) / count;
}

/**
 * Which x labels to draw: `limit` of them spread evenly, always including the first and the
 * last. Fewer points than the limit all get one.
 */
export function tickIndices(count: number, limit: number): number[] {
  if (count <= 0) return [];
  if (count <= limit) return Array.from({ length: count }, (_, index) => index);
  if (limit <= 1) return [count - 1];
  const picked = new Set<number>();
  for (let tick = 0; tick < limit; tick += 1) {
    picked.add(Math.round((tick * (count - 1)) / (limit - 1)));
  }
  return [...picked].sort((a, b) => a - b);
}

/**
 * The x labels for both screen sizes: up to `desktopLimit` on a desktop, four on a phone. A label
 * wanted by only one size says so, and the class that hides it from the other is in `hideOn`.
 */
export function axisTicks(
  count: number,
  desktopLimit: number,
): Array<{ index: number; hideOn: string }> {
  const desktop = new Set(tickIndices(count, desktopLimit));
  const phone = new Set(tickIndices(count, 4));
  return [...new Set([...desktop, ...phone])]
    .sort((a, b) => a - b)
    .map((index) => ({
      index,
      hideOn:
        desktop.has(index) && phone.has(index)
          ? ""
          : desktop.has(index)
            ? "max-sm:hidden"
            : "sm:hidden",
    }));
}

/** An SVG path through `points` given as shares of the plot (x right, y up), in a 0..100 box. */
export function linePath(points: ReadonlyArray<readonly [number, number]>): string {
  return points
    .map(
      ([x, y], index) =>
        `${index === 0 ? "M" : "L"}${Number((x * 100).toFixed(2))} ${Number(((1 - y) * 100).toFixed(2))}`,
    )
    .join(" ");
}

/** Wraps a tooltip line's spoken variant: "£2,104,500 · \u0001▲ 21%\u0002Up 21%, better\u0001". */
export const SPOKEN_START = "\u0001";
export const SPOKEN_MID = "\u0002";

/** A piece of a tooltip line whose visible text is a glyph or abbreviation and whose spoken form is words. */
export function spoken(visible: string, words: string): string {
  return `${SPOKEN_START}${visible}${SPOKEN_MID}${words}${SPOKEN_START}`;
}
