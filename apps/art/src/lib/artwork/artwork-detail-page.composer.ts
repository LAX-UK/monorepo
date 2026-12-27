import type { ArtViewerState } from "@/lib/art-viewer-state";
import { artistIntro } from "@/lib/artist/artist-profile.vm";
import {
  type CatalogueArtworkCardVm,
  artistHref,
  artworkHref,
  buildCatalogueArtworkCards,
} from "@/lib/catalogue/catalogue-artwork-card.vm";
import { type ArtEnquiryContact, toArtEnquiryContact } from "@/lib/enquiry/art-enquiry-contact";
import {
  type EnquiryConfirmationVm,
  buildEnquiryConfirmation,
} from "@/lib/enquiry/enquiry-confirmation.vm";
import type { ArtFavoriteAuth } from "@/lib/favorites/favorite-auth";
import { loadViewerFavoriteContext } from "@/lib/favorites/viewer-favorites";
import type {
  ArtCataloguePort,
  ArtEcosystemPort,
  ArtFavoritesReadPort,
  ArtViewerPort,
} from "@/lib/ports";
import { presentArtworkAvailability } from "@/lib/presenters/artwork-availability.presenter";
import {
  isArtworkEnquiryAvailable,
  resolveArtworkPriceLabel,
} from "@/lib/presenters/artwork-commerce.presenter";
import { artworkJsonLd } from "@/lib/seo/art-structured-data";
import {
  type SeoMetadataTitle,
  seoMetadataDescription,
  seoMetadataTitle,
} from "@/lib/seo/seo-metadata";
import { GALLERY_CONTACT, type JsonLd } from "@auction/branding";
import { marketingArtistFactsLine, marketingRailHasEnough } from "@auction/marketing-ui";
import { artworkAlt } from "@auction/marketing-ui/artwork-alt";
import type {
  PublicArtistDetail,
  PublicArtworkDetail,
  PublicArtworkSummary,
} from "@auction/shop-contracts";
import { artworkImagePreview } from "@auction/shop-contracts/image-preview";
import {
  ARTWORK_FAQS,
  type ArtworkBreadcrumbItem,
  type ArtworkFaqVm,
  type ArtworkPromiseVm,
  type ArtworkSpecRow,
  artworkCategoryHref,
  artworkCertificateLine,
  artworkPriceNote,
  artworkPromise,
  artworkStageRatio,
  buildArtworkBreadcrumb,
  buildArtworkKeySpecs,
} from "./artwork-detail.vm";
import {
  SHOP_EDITIONS_LIMIT,
  type ShopEditionLinkVm,
  buildShopEditionLinks,
  shopBaseUrl,
} from "./shop-editions.vm";

export type ArtworkEnquiryVm =
  | { kind: "unavailable" }
  | { kind: "account_unavailable"; message: string }
  | {
      kind: "ready";
      contact: ArtEnquiryContact;
      artistName: string;
      imageUrl: string | null;
      autoOpen: boolean;
      confirmation: EnquiryConfirmationVm;
    };

/** The specialist enquiry offered in the conversations block. */
export type ArtworkSpecialistContactVm =
  | { kind: "ready"; viewer: ArtViewerState }
  | { kind: "unavailable" };

export type ArtworkGalleryImageVm = {
  url: string;
  alt: string;
  /** The picture's stored preview, drawn under it while it loads; absent when none is stored. */
  blurDataUrl?: string;
  /** The picture's main colour as `#rrggbb`, drawn when there is no preview. */
  plate?: string;
};

export type ArtworkArtistVm = {
  slug: string;
  name: string;
  href: string;
  portraitUrl: string | null;
  /** One sentence: the short biography, else the biography's first sentence. */
  bio: string | null;
  /** "British · b. 1956 · Painter"; null when nothing is known. */
  facts: string | null;
  following: boolean;
};

export type ArtworkDetailVm = {
  slug: string;
  title: string;
  breadcrumb: ArtworkBreadcrumbItem[];
  /** Catalogue filtered to this work's object type ("More from this category"). */
  categoryHref: string | null;
  artistName: string;
  artistHref: string;
  galleryImages: ArtworkGalleryImageVm[];
  /** Width-to-height ratio of the image stage from the work's size; null lets the image decide. */
  stageRatio: number | null;
  priceLabel: string;
  /** Who replies and where to see the work; null once the work is sold. */
  promise: ArtworkPromiseVm | null;
  /** Questions collectors ask, as pills that open their answers. */
  faqs: ArtworkFaqVm[];
  /** Discretion line under the price; null once the work is sold. */
  priceNote: string | null;
  /** Edition availability ("Limited edition of 10 · Available"); null for originals. */
  availabilityNote: string | null;
  keySpecs: ArtworkSpecRow[];
  description: string | null;
  certificateLine: string | null;
  provenance: string | null;
  exhibitionHistory: string | null;
  relatedArtworks: CatalogueArtworkCardVm[];
  /** Heading and "View all" target matching where the related works came from. */
  relatedSection: { title: string; viewAllHref: string; viewAllSrLabel: string };
  enquiry: ArtworkEnquiryVm;
  specialistContact: ArtworkSpecialistContactVm;
  /** Null hides the artist block (the artist read failed or returned nothing). */
  artist: ArtworkArtistVm | null;
  /** lax shop editions made from this original; empty hides "Editions available in lax shop". */
  shopEditions: ShopEditionLinkVm[];
  saved: boolean;
  favoriteAuth: ArtFavoriteAuth;
  structuredData: JsonLd[];
};

export type ArtworkDetailPageResult =
  | { kind: "ok"; vm: ArtworkDetailVm }
  | { kind: "not_found" }
  | { kind: "unavailable" };

function resolveEnquiry(
  artwork: PublicArtworkDetail,
  viewer: ArtViewerState,
  enquireRequested: boolean,
): ArtworkEnquiryVm {
  if (!isArtworkEnquiryAvailable(artwork)) return { kind: "unavailable" };
  switch (viewer.kind) {
    case "authenticated":
    case "guest":
      return {
        kind: "ready",
        contact: toArtEnquiryContact(viewer),
        artistName: artwork.artistName,
        imageUrl: artwork.imageUrl,
        autoOpen: enquireRequested,
        confirmation: buildEnquiryConfirmation({ viewer, subject: "artwork" }),
      };
    case "disabled":
    case "unavailable":
      return { kind: "account_unavailable", message: viewer.message };
  }
}

function resolveSpecialistContact(viewer: ArtViewerState): ArtworkSpecialistContactVm {
  switch (viewer.kind) {
    case "authenticated":
    case "guest":
      return { kind: "ready", viewer };
    case "disabled":
    case "unavailable":
      return { kind: "unavailable" };
  }
}

function buildArtistVm(
  artist: PublicArtistDetail,
  followedArtistSlugs: ReadonlySet<string>,
): ArtworkArtistVm {
  return {
    slug: artist.slug,
    name: artist.name,
    href: artistHref(artist.slug),
    portraitUrl: artist.portraitUrl,
    bio: artistIntro(artist),
    facts: marketingArtistFactsLine({
      nationality: artist.nationality ?? null,
      birthYear: artist.birthYear ?? null,
      deathYear: artist.deathYear ?? null,
      discipline: artist.discipline,
    }),
    following: followedArtistSlugs.has(artist.slug),
  };
}

export async function composeArtworkDetailPage(
  services: {
    catalogue: ArtCataloguePort;
    viewer: ArtViewerPort;
    favorites: ArtFavoritesReadPort;
    ecosystem: ArtEcosystemPort;
  },
  input: { slug: string; enquireRequested: boolean; siteUrl: URL },
): Promise<ArtworkDetailPageResult> {
  const favoritesPromise = loadViewerFavoriteContext(services, artworkHref(input.slug), {
    savedArtworks: true,
    followedArtists: true,
  });
  let artwork: PublicArtworkDetail | null;
  try {
    artwork = await services.catalogue.getArtwork(input.slug);
  } catch {
    await favoritesPromise;
    return { kind: "unavailable" };
  }
  if (!artwork) {
    await favoritesPromise;
    return { kind: "not_found" };
  }
  const relatedPromise = loadRelatedArtworks(services.catalogue, artwork);
  // The artist block is optional: a failed read hides it instead of failing the page.
  const artistPromise = services.catalogue.getArtist(artwork.artistSlug).catch(() => null);
  const shopEditionsPromise = loadShopEditions(services, artwork);
  const favorites = await favoritesPromise;
  const [relatedPage, artist, shopEditions] = await Promise.all([
    relatedPromise,
    artistPromise,
    shopEditionsPromise,
  ]);
  const availability = presentArtworkAvailability(artwork);

  return {
    kind: "ok",
    vm: {
      slug: artwork.slug,
      title: artwork.title,
      breadcrumb: buildArtworkBreadcrumb(artwork),
      categoryHref: artworkCategoryHref(artwork),
      artistName: artwork.artistName,
      artistHref: artistHref(artwork.artistSlug),
      galleryImages: buildGalleryImages(artwork),
      stageRatio: artworkStageRatio(artwork),
      priceLabel: resolveArtworkPriceLabel(artwork),
      priceNote: artworkPriceNote(artwork),
      promise: artworkPromise(artwork, GALLERY_CONTACT),
      faqs: [...ARTWORK_FAQS],
      availabilityNote: availability.isEdition ? availability.headline : null,
      keySpecs: buildArtworkKeySpecs(artwork),
      description: artwork.description,
      certificateLine: artworkCertificateLine(artwork),
      provenance: artwork.provenance ?? null,
      exhibitionHistory: artwork.exhibitionHistory ?? null,
      // A rail of one or two works ends in empty space, so it shows from three.
      relatedArtworks: marketingRailHasEnough(relatedPage.items.length)
        ? buildCatalogueArtworkCards(relatedPage.items, favorites.savedArtworkSlugs)
        : [],
      relatedSection: relatedPage.fromCollection
        ? { title: "More in this collection", viewAllHref: "/artworks", viewAllSrLabel: "artworks" }
        : {
            title: `More by ${artwork.artistName}`,
            viewAllHref: artistHref(artwork.artistSlug),
            viewAllSrLabel: `works by ${artwork.artistName}`,
          },
      enquiry: resolveEnquiry(artwork, favorites.viewer, input.enquireRequested),
      specialistContact: resolveSpecialistContact(favorites.viewer),
      artist: artist ? buildArtistVm(artist, favorites.followedArtistSlugs) : null,
      shopEditions,
      saved: favorites.savedArtworkSlugs.has(artwork.slug),
      favoriteAuth: favorites.favoriteAuth,
      structuredData: artworkJsonLd(artwork, input.siteUrl),
    },
  };
}

/**
 * Editions of an original on lax shop. Optional, like the artist block: a failed read, or a Shop
 * URL that is not configured, leaves the section out instead of failing the page.
 */
async function loadShopEditions(
  services: { catalogue: ArtCataloguePort; ecosystem: ArtEcosystemPort },
  artwork: PublicArtworkDetail,
): Promise<ShopEditionLinkVm[]> {
  if (artwork.eligibleForEditionAllocation) return [];
  const shop = shopBaseUrl(services.ecosystem.crossProductLinks());
  if (!shop) return [];
  const editions = await services.catalogue
    .listShopEditionsOfOriginal(artwork.slug, SHOP_EDITIONS_LIMIT)
    .catch(() => ({ items: [] }));
  return buildShopEditionLinks(editions.items, shop, artwork.imageUrl);
}

export const RELATED_ARTWORKS_LIMIT = 4;

type RelatedArtworks = { items: PublicArtworkSummary[]; fromCollection: boolean };

/** Same-category works first (`relatedTo`), topped up with the artist's other works. */
async function loadRelatedArtworks(
  catalogue: ArtCataloguePort,
  artwork: PublicArtworkDetail,
): Promise<RelatedArtworks> {
  const [byCategory, byArtist] = await Promise.all([
    catalogue
      .listArtworks({ relatedTo: artwork.slug, limit: RELATED_ARTWORKS_LIMIT + 1 })
      .catch(() => ({ items: [] })),
    catalogue
      .listArtworks({ artistSlugs: [artwork.artistSlug], limit: RELATED_ARTWORKS_LIMIT + 1 })
      .catch(() => ({ items: [] })),
  ]);
  const seen = new Set([artwork.slug]);
  const related: PublicArtworkSummary[] = [];
  let fromCollection = false;
  for (const [source, items] of [
    ["collection", byCategory.items],
    ["artist", byArtist.items],
  ] as const) {
    for (const item of items) {
      if (related.length === RELATED_ARTWORKS_LIMIT) break;
      if (seen.has(item.slug)) continue;
      seen.add(item.slug);
      related.push(item);
      if (source === "collection" && item.artistSlug !== artwork.artistSlug) fromCollection = true;
    }
  }
  return { items: related, fromCollection };
}

function buildGalleryImages(artwork: PublicArtworkDetail): ArtworkGalleryImageVm[] {
  const listed = (artwork.images ?? []).filter((image) => image.url);
  const pictures =
    listed.length > 0
      ? listed.map((image) => ({
          url: image.url,
          staffAlt: image.alt,
          ...artworkImagePreview(image),
        }))
      : artwork.imageUrl
        ? [
            {
              url: artwork.imageUrl,
              staffAlt: null,
              // An older work with no gallery rows: the card's pair stands in for the picture's own.
              ...artworkImagePreview({
                blurDataUrl: artwork.imageBlurDataUrl,
                dominantHex: artwork.imagePlate,
              }),
            },
          ]
        : [];
  return pictures.map(({ url, staffAlt, ...preview }, i) => ({
    url,
    ...preview,
    alt: artworkAlt({
      title: artwork.title,
      artist: artwork.artistName,
      year: artwork.yearCreated,
      medium: artwork.medium,
      staffAlt,
      position: { index: i + 1, count: pictures.length },
    }),
  }));
}

export type ArtworkDetailMetadataVm =
  | {
      kind: "ok";
      title: SeoMetadataTitle;
      description: string;
      canonicalPath: string;
      imageUrl: string | null;
    }
  | { kind: "not_found" }
  | { kind: "unavailable" };

export async function composeArtworkDetailMetadata(
  catalogue: ArtCataloguePort,
  slug: string,
): Promise<ArtworkDetailMetadataVm> {
  try {
    const artwork = await catalogue.getArtwork(slug);
    if (!artwork) return { kind: "not_found" };
    return {
      kind: "ok",
      title: seoMetadataTitle(artwork, artwork.title),
      description:
        seoMetadataDescription(artwork, artwork.description) ??
        `${artwork.title} by ${artwork.artistName} at lax art.`,
      canonicalPath: artworkHref(artwork.slug),
      imageUrl: artwork.imageUrl,
    };
  } catch {
    return { kind: "unavailable" };
  }
}
