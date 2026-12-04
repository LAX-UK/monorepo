import * as Sentry from "@sentry/nextjs";

/** The most rows the public list endpoints return per call; asking for more is a 400. */
export const SITEMAP_PAGE_SIZE = 100;

/** A call that reads one page of rows starting at `offset`. It throws when the read fails. */
export type SitemapPageReader<T> = (offset: number) => Promise<T[]>;

export type CollectedRows<T> = {
  rows: T[];
  /** The read failed part-way: `rows` holds what was fetched before it. */
  failed: boolean;
  /** The cap stopped the walk before the list ended. */
  truncated: boolean;
};

/**
 * Reads a list page by page within the API's page limit, up to `maxRows`. A failed read is
 * reported to Sentry and the rows fetched so far are returned, so one bad page never empties the
 * sitemap and never goes unnoticed. Rows are de-duplicated by `keyOf`, since a list that changes
 * while it is walked can repeat a row across two pages. Lists that can return the same row (an
 * ATG lot is in both the scheduled and the active list) share one `seen` set, so a repeat is
 * neither listed twice nor counted against the cap.
 */
export async function collectSitemapRows<T>(input: {
  label: string;
  readPage: SitemapPageReader<T>;
  keyOf: (row: T) => string;
  maxRows: number;
  seen?: Set<string>;
}): Promise<CollectedRows<T>> {
  const rows: T[] = [];
  const seen = input.seen ?? new Set<string>();
  let offset = 0;
  try {
    for (;;) {
      const page = await input.readPage(offset);
      let added = 0;
      for (const row of page) {
        const key = input.keyOf(row);
        if (seen.has(key)) continue;
        // An unseen row beyond the cap: the list really is cut short.
        if (rows.length >= input.maxRows) {
          Sentry.captureMessage(`Sitemap list "${input.label}" reached its cap`, {
            level: "warning",
            tags: { area: "sitemap", list: input.label },
            fingerprint: ["sitemap-list-capped", input.label],
            extra: { maxRows: input.maxRows },
          });
          return { rows, failed: false, truncated: true };
        }
        seen.add(key);
        rows.push(row);
        added += 1;
      }
      // A page can come back shorter than asked when the reader drops rows it cannot use, so
      // only an empty page (or one that repeats rows already seen) ends the list.
      if (added === 0) return { rows, failed: false, truncated: false };
      offset += SITEMAP_PAGE_SIZE;
    }
  } catch (error) {
    // One fingerprint per list, so a crawler hitting /sitemap.xml during an outage groups.
    Sentry.captureException(error, {
      tags: { area: "sitemap", list: input.label },
      fingerprint: ["sitemap-list-failed", input.label],
      extra: { fetched: rows.length },
    });
    return { rows, failed: true, truncated: false };
  }
}
