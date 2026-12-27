import { artistKindMeta } from "@/lib/artists/kind-presenter";
import {
  LAX_PRODUCT_NAMES,
  SITE_NAME,
  SITE_SEO_NAME,
  SITE_TAGLINE,
  SITE_TWITTER_HANDLE,
  productTitleTemplate,
} from "@/lib/brand";
import {
  isIndexingAllowedAtBuildTime,
  noindexRobotsMetadata,
  withIndexingPolicy,
} from "@/lib/seo/is-indexing-allowed";
import { truncateMetaDescription } from "@/lib/seo/meta-description";
import { artistPath, lotPath, salePath } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import type { ArtistKind, Lot, Sale } from "@auction/types";
import type { Metadata } from "next";

const twitterCardBase = {
  card: "summary_large_image" as const,
  site: SITE_TWITTER_HANDLE,
  creator: SITE_TWITTER_HANDLE,
};

/**
 * The default lax bid share card, served by the site's own `opengraph-image` route. A page that
 * sets `openGraph` of its own does not inherit the card the route file gives its parents, so the
 * pages that use the default name it here.
 */
function defaultShareImage(base: string) {
  return {
    url: `${base}/opengraph-image`,
    width: 1200,
    height: 630,
    alt: SITE_NAME,
  };
}

/** Open Graph / Twitter text fields only — images come from co-located `opengraph-image.tsx`. */
function socialTextFields(opts: {
  url: string;
  title: string;
  description: string;
  type?: "website" | "profile";
  /** The card to share with the page, when the page has no `opengraph-image` file of its own. */
  image?: ReturnType<typeof defaultShareImage>;
}) {
  return {
    openGraph: {
      type: opts.type ?? "website",
      locale: "en_GB",
      url: opts.url,
      title: opts.title,
      description: opts.description,
      ...(opts.image ? { images: [opts.image] } : {}),
    },
    twitter: {
      ...twitterCardBase,
      title: opts.title,
      description: opts.description,
      ...(opts.image ? { images: [opts.image.url] } : {}),
    },
  };
}

export function rootMetadataBase(): Metadata {
  const base = getSiteUrl();
  return {
    metadataBase: new URL(base),
    title: productTitleTemplate("bid", { fallback: SITE_SEO_NAME }),
    description: SITE_TAGLINE,
    openGraph: {
      type: "website",
      locale: "en_GB",
      siteName: SITE_NAME,
      url: base,
      title: SITE_SEO_NAME,
      description: SITE_TAGLINE,
    },
    twitter: {
      ...twitterCardBase,
      title: SITE_SEO_NAME,
      description: SITE_TAGLINE,
    },
    robots: isIndexingAllowedAtBuildTime()
      ? { index: true, follow: true }
      : noindexRobotsMetadata(),
  };
}

/** Static marketing / legal pages */
export function metadataForStatic(opts: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const base = getSiteUrl();
  const path = opts.path.startsWith("/") ? opts.path : `/${opts.path}`;
  const url = `${base}${path}`;
  const fullTitle = `${opts.title} · ${SITE_NAME}`;
  return withIndexingPolicy({
    title: opts.title,
    description: opts.description,
    alternates: { canonical: url },
    ...socialTextFields({
      url,
      title: fullTitle,
      description: opts.description,
      image: defaultShareImage(base),
    }),
  });
}

/** Faceted listing pages (search, future faceted catalog) — `noIndex` mirrors thin-URL hygiene. */
export function metadataForListing(opts: {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}): Metadata {
  const base = metadataForStatic({
    title: opts.title,
    description: opts.description,
    path: opts.path,
  });
  if (opts.noIndex) {
    return { ...base, robots: { index: false, follow: true } };
  }
  return withIndexingPolicy(base);
}

/** Sale catalog page */
export function metadataForSale(
  sale: Pick<Sale, "id" | "title" | "description">,
  opts?: { hasPress?: boolean; hasDayMedia?: boolean },
): Metadata {
  const base = getSiteUrl();
  const url = `${base}${salePath(sale)}`;
  let desc =
    (sale.description?.trim() ? truncateMetaDescription(sale.description) : null) ??
    `Browse lots and bidding in ${sale.title} — ${SITE_NAME}.`;
  const extras: string[] = [];
  if (opts?.hasPress) extras.push("press coverage");
  if (opts?.hasDayMedia) extras.push("auction-day photos");
  if (extras.length > 0) {
    desc = `${desc} Includes ${extras.join(" and ")}.`;
  }
  const fullTitle = `${sale.title} · ${SITE_NAME}`;
  return withIndexingPolicy({
    title: sale.title,
    description: desc,
    alternates: { canonical: url },
    ...socialTextFields({ url, title: fullTitle, description: desc }),
  });
}

/** Press hub archive */
export function metadataForPressHub(opts?: {
  searchQuery?: string;
  year?: number;
  /** Faceted or paginated hub views — canonical stays `/press`. */
  noIndex?: boolean;
}): Metadata {
  const base = getSiteUrl();
  const url = `${base}/press`;
  const title = "Press & media";
  let description = `Press coverage archive, auction-day photography, and media resources for journalists covering ${SITE_SEO_NAME}.`;
  if (opts?.searchQuery) {
    description = `Press coverage matching “${opts.searchQuery}” — ${description}`;
  } else if (opts?.year != null) {
    description = `Press coverage from ${opts.year} — ${description}`;
  }
  const fullTitle = `${title} · ${SITE_NAME}`;
  const meta = withIndexingPolicy({
    title,
    description,
    alternates: {
      canonical: url,
      types: {
        "application/rss+xml": `${base}/press/feed.xml`,
      },
    },
    ...socialTextFields({ url, title: fullTitle, description }),
  });
  if (opts?.noIndex) {
    return { ...meta, robots: { index: false, follow: true } };
  }
  return meta;
}

export function metadataForLot(auction: Pick<Lot, "id" | "title" | "description">): Metadata {
  const base = getSiteUrl();
  const url = `${base}${lotPath(auction)}`;
  const title = `${auction.title}`;
  const description =
    (auction.description?.trim() ? truncateMetaDescription(auction.description) : null) ??
    `Bid on ${auction.title} — curated fine art auction.`;
  const ogTitle = `${title} · ${SITE_NAME}`;
  return withIndexingPolicy({
    title,
    description,
    alternates: { canonical: url },
    ...socialTextFields({ url, title: ogTitle, description }),
  });
}

export function metadataForNotFound(title: string, description?: string): Metadata {
  const productTitle = `${title} \u00B7 ${LAX_PRODUCT_NAMES.bid}`;
  return {
    title: { absolute: productTitle },
    description: description ?? productTitle,
    robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  };
}

/** Defense-in-depth metadata for private (dashboard / admin / accountant)
 * routes. Robots.txt already disallows these paths but accidental link sharing
 * could still index them; this metadata provides an HTML-level signal.
 */
export function metadataForPrivate(title: string, description?: string): Metadata {
  return {
    title,
    description: description ?? `${title} \u00B7 ${SITE_NAME}`,
    robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  };
}

export function metadataForSeller(seller: { id: string; name: string }): Metadata {
  const base = getSiteUrl();
  const url = `${base}${artistPath(seller)}`;
  const ogTitle = `${seller.name} · ${SITE_NAME}`;
  const description = `Lots and auctions from ${seller.name}.`;
  return withIndexingPolicy({
    title: `${seller.name} · Seller`,
    description,
    alternates: { canonical: url },
    ...socialTextFields({
      url,
      title: ogTitle,
      description: `Seller profile — ${seller.name}`,
      type: "profile",
    }),
  });
}

/**
 * An artist, maker or brand profile. The tab title names the kind the registry holds
 * ("Albrecht Dürer · Artist"), not the seller role the profile does not play.
 */
export function metadataForArtist(artist: {
  id: string;
  name: string;
  kind?: ArtistKind | null | undefined;
}): Metadata {
  const base = getSiteUrl();
  const url = `${base}${artistPath(artist)}`;
  const kindLabel = artistKindMeta(artist.kind ?? "artist").label;
  return withIndexingPolicy({
    title: `${artist.name} · ${kindLabel}`,
    description: `Works and auction results for ${artist.name}.`,
    alternates: { canonical: url },
    ...socialTextFields({
      url,
      title: `${artist.name} · ${SITE_NAME}`,
      description: `${kindLabel} profile - ${artist.name}`,
      type: "profile",
    }),
  });
}
