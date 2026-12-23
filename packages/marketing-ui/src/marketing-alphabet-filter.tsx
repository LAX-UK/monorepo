import { ScrollRow } from "@auction/ui";
import { filterChipClass } from "@auction/ui/lax/filter-chip-class";
import Link from "next/link";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** Letter key: `a`–`z`, `#` for names starting with a digit, `other` for anything else. */
export type MarketingAlphabetLetterCount = { letter: string; count: number };

export type MarketingAlphabetFilterProps = {
  /** Directory path, e.g. `/artists`. Ignored when `hrefFor` is given. */
  basePath: string;
  /** Active letter (any case), `#`, `other`, or null for “All”. */
  active: string | null | undefined;
  /** Builds the link for a letter (lower case, `#`, `other`) or null for “All”. */
  hrefFor?: (letter: string | null) => string;
  /** When given, letters with no names are shown but not linked. */
  counts?: readonly MarketingAlphabetLetterCount[] | undefined;
  /** Adds “#” (digits) and “Other” buckets after Z. */
  includeOtherBuckets?: boolean;
  ariaLabel?: string;
  className?: string;
};

export function marketingAlphabetHref(basePath: string, letter: string | null): string {
  return letter ? `${basePath}?letter=${letter.toLowerCase()}` : basePath;
}

type Item = { key: string; label: string; letter: string | null; spoken?: string };

/**
 * “All” + A–Z first-letter filter as crawlable links, drawn from the kit's filter chip states.
 * One line at every width: it fits on a desktop, and on a phone it scrolls sideways under the
 * `ScrollRow` fade with the active letter kept in view.
 */
export function MarketingAlphabetFilter({
  basePath,
  active,
  hrefFor,
  counts,
  includeOtherBuckets = false,
  ariaLabel = "Filter by first letter",
  className,
}: MarketingAlphabetFilterProps) {
  const current = active?.trim().toLowerCase() || null;
  const href = hrefFor ?? ((letter: string | null) => marketingAlphabetHref(basePath, letter));
  const countFor = (letter: string) => counts?.find((c) => c.letter === letter)?.count;
  const items: Item[] = [
    { key: "all", label: "All", letter: null },
    ...LETTERS.map((L) => ({ key: L, label: L, letter: L.toLowerCase() })),
    ...(includeOtherBuckets
      ? [
          { key: "digits", label: "#", letter: "#", spoken: "Names starting with a number" },
          { key: "other", label: "Other", letter: "other", spoken: "Other names" },
        ]
      : []),
  ];

  return (
    <ScrollRow as="nav" aria-label={ariaLabel} ringRoom {...(className ? { className } : {})}>
      <ul className="flex w-max gap-0.5">
        {items.map((item) => {
          const isActive =
            item.letter === null
              ? current === null || current === "all"
              : item.letter === "#"
                ? current === "#" || /^[0-9]$/.test(current ?? "")
                : item.letter === current;
          const count = item.letter ? countFor(item.letter) : undefined;
          const empty = counts !== undefined && item.letter !== null && !count && !isActive;
          const spoken = item.spoken ?? item.label;
          // “All” and “Other” are words, so they are pills; a letter or “#” is a cell.
          const layout = item.letter === null || item.letter === "other" ? "pill" : "cell";
          if (empty) {
            return (
              <li key={item.key}>
                <span
                  aria-disabled="true"
                  aria-label={`${spoken}, no names`}
                  className={filterChipClass({ unavailable: true, layout })}
                >
                  {item.label}
                </span>
              </li>
            );
          }
          return (
            <li key={item.key}>
              <Link
                href={href(item.letter)}
                aria-current={isActive ? "page" : undefined}
                {...(item.spoken ? { "aria-label": item.spoken } : {})}
                className={filterChipClass({ selected: isActive, layout })}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </ScrollRow>
  );
}
