import type { PublicArtistDirectoryRow } from "@auction/types";

export function directoryRow(
  id: string,
  overrides: Partial<PublicArtistDirectoryRow> = {},
): PublicArtistDirectoryRow {
  return {
    id,
    displayName: `Artist ${id}`,
    slug: `artist-${id}`,
    portraitUrl: null,
    heroImageUrl: null,
    workImageUrl: null,
    featuredWorkImageUrl: null,
    shortBio: null,
    longBio: null,
    statement: null,
    nationality: null,
    location: null,
    countryCode: null,
    birthYear: null,
    deathYear: null,
    foundedYear: null,
    dissolvedYear: null,
    websiteUrl: null,
    socialLinks: {},
    attributes: {},
    featured: false,
    verified: false,
    archived: false,
    kind: "artist",
    ownerUserId: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    lotCount: 0,
    resultCount: 0,
    ...overrides,
  };
}
