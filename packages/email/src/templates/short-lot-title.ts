const MAX_TITLE = 60;

/** Lot titles are cut at 60 characters in a subject or heading. */
export function shortLotTitle(title: string): string {
  const t = title.trim();
  return t.length > MAX_TITLE ? `${t.slice(0, MAX_TITLE - 1).trimEnd()}…` : t;
}
