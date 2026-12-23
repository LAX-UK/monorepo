/**
 * A page title on a cover should read in two lines on a desktop and three on a 375px phone. The
 * widths are estimates, in characters, of the title column at each size, so a long title is
 * caught before it is published.
 */
export const PAGE_TITLE_FIT = {
  desktop: { maxLines: 2, charsPerLine: 26 },
  phone: { maxLines: 3, charsPerLine: 17 },
} as const;

export type PageTitleSize = keyof typeof PAGE_TITLE_FIT;

export type PageTitleFit = {
  /** Lines the title takes at each size. */
  lines: Record<PageTitleSize, number>;
  /** The sizes where the title runs past its limit; empty when it fits everywhere. */
  tooLong: PageTitleSize[];
};

/** Counts the lines a title takes when words wrap greedily; a word longer than a line is split. */
export function titleLineCount(title: string, charsPerLine: number): number {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  let lines = 1;
  let used = 0;
  for (const word of words) {
    let remaining = word.length;
    if (used > 0 && used + 1 + remaining <= charsPerLine) {
      used += 1 + remaining;
      continue;
    }
    if (used > 0) {
      lines += 1;
      used = 0;
    }
    while (remaining > charsPerLine) {
      lines += 1;
      remaining -= charsPerLine;
    }
    used = remaining;
  }
  return lines;
}

/** How a page title wraps at each size, and where it runs past two lines (desktop) or three (phone). */
export function pageTitleFit(title: string): PageTitleFit {
  const sizes = Object.keys(PAGE_TITLE_FIT) as PageTitleSize[];
  const lines = {} as Record<PageTitleSize, number>;
  const tooLong: PageTitleSize[] = [];
  for (const size of sizes) {
    const { maxLines, charsPerLine } = PAGE_TITLE_FIT[size];
    lines[size] = titleLineCount(title, charsPerLine);
    if (lines[size] > maxLines) tooLong.push(size);
  }
  return { lines, tooLong };
}
