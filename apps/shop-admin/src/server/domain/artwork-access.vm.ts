/** The one-line reasons an artworks page is locked, naming the missing permission in plain words. */
export const ARTWORK_ACCESS_REASON = {
  view: "Opening artworks needs catalogue access, which your role doesn’t include.",
  edit: "Adding or changing artworks needs the catalogue editing permission, which your role doesn’t include.",
} as const;
