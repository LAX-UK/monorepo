/**
 * The not-found copy for Shop's artist and category pages, in the family's 404 voice ("We can’t
 * find that artist", as Bid says it) with a way to browse the full list (CSW-62).
 */
export const DETAIL_NOT_FOUND_COPY = {
  artist: {
    title: "We can’t find that artist",
    description: "They may have moved or no longer be shown. Try the full list of artists.",
    browse: { href: "/artists", label: "Browse artists" },
  },
  category: {
    title: "We can’t find that category",
    description: "It may have moved or no longer be shown. Try the full list of categories.",
    browse: { href: "/categories", label: "Browse categories" },
  },
} as const;

export type DetailNotFoundKind = keyof typeof DETAIL_NOT_FOUND_COPY;
