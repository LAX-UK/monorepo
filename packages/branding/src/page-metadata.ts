/**
 * Page metadata every LAX product shares: the document language, the tab title pattern, the
 * browser toolbar colour and the web app manifest. One helper per choice, so the products cannot
 * drift apart again (UX audit IDS-5, IDS-6, IDS-10, IDS-11, IDS-30).
 *
 * Framework-free: the return values are shaped like Next.js `Metadata`, `Viewport` and
 * `MetadataRoute.Manifest`, and hosted sign-in gets the same values as HTML tags.
 */

import type { LaxBrandProduct } from "./brand-identity.js";
import { LAX_FAVICON_PUBLIC_BASE_PATH } from "./favicons.js";
import { LAX_PRODUCT_NAMES } from "./product-names.js";

/** The document language of every LAX page. The copy is UK English. */
export const LAX_LANG = "en-GB" as const;

/** A product with a browser tab of its own: the four client products and lax admin. */
export type LaxTitledProduct = LaxBrandProduct | "admin";

const TITLED_PRODUCT_NAMES: Readonly<Record<LaxTitledProduct, string>> = {
  ...LAX_PRODUCT_NAMES,
  admin: "lax admin",
};

/** The product name a tab title ends with. */
export function laxTitledProductName(product: LaxTitledProduct): string {
  return TITLED_PRODUCT_NAMES[product];
}

/** Between the page name and the product name in a tab title: "Basket · lax shop". */
export const LAX_TITLE_SEPARATOR = " · " as const;

/**
 * A root layout's `title`: pages pass only their own name and the product is added once, so no
 * page can forget it. `fallback` replaces the bare product name for a page with no title.
 */
export function productTitleTemplate(
  product: LaxTitledProduct,
  options: { fallback?: string } = {},
): { default: string; template: string } {
  const name = laxTitledProductName(product);
  return { default: options.fallback ?? name, template: `%s${LAX_TITLE_SEPARATOR}${name}` };
}

/**
 * A whole tab title, for places outside a Next title template (hosted sign-in, social cards). A
 * page name that already ends with the product name is returned unchanged.
 */
export function productPageTitle(product: LaxTitledProduct, page: string): string {
  const name = laxTitledProductName(product);
  const suffix = `${LAX_TITLE_SEPARATOR}${name}`;
  // Compared without case, so a page name that still spells the product another way is not given a second one.
  const given = page.toLowerCase();
  if (given === name.toLowerCase() || given.endsWith(suffix.toLowerCase())) return page;
  return `${page}${suffix}`;
}

/**
 * The client page surface, light and dark: `--lax-page` in `public/lax-system.css`. The browser
 * toolbar takes this colour, so it matches the page in every product.
 */
export const LAX_PAGE_THEME_COLORS = { light: "#ffffff", dark: "#121414" } as const;

export type LaxThemeColor = { media: string; color: string };

const THEME_COLORS: readonly LaxThemeColor[] = [
  { media: "(prefers-color-scheme: light)", color: LAX_PAGE_THEME_COLORS.light },
  { media: "(prefers-color-scheme: dark)", color: LAX_PAGE_THEME_COLORS.dark },
];

/** A root layout's `viewport`: the toolbar colour follows the page in light and dark. */
export function laxViewport(): { themeColor: LaxThemeColor[] } {
  return { themeColor: THEME_COLORS.map((entry) => ({ ...entry })) };
}

/** The same toolbar colours as `<meta>` tags, for hosted sign-in's own HTML. */
export function laxThemeColorMetaTags(): string {
  return THEME_COLORS.map(
    ({ media, color }) => `  <meta name="theme-color" media="${media}" content="${color}">`,
  ).join("\n");
}

export type LaxManifestIcon = {
  src: string;
  sizes: string;
  type: string;
  purpose?: "any" | "maskable" | "monochrome";
};

export type LaxWebManifest = {
  id: string;
  name: string;
  short_name: string;
  description?: string;
  start_url: string;
  scope: string;
  display: "standalone";
  background_color: string;
  theme_color: string;
  lang: typeof LAX_LANG;
  icons: LaxManifestIcon[];
};

export type LaxWebManifestOptions = {
  description?: string;
  /** Replaces the shared LAX icons, for a product that serves its own. */
  icons?: LaxManifestIcon[];
};

/** The shared LAX app icons in `@auction/branding/favicons`, as each app serves them. */
export function laxManifestIcons(
  basePath: string = LAX_FAVICON_PUBLIC_BASE_PATH,
): LaxManifestIcon[] {
  return [
    {
      src: `${basePath}/android-chrome-192x192.png`,
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    },
  ];
}

/**
 * A product's web app manifest. It installs under the product name, its colours match the
 * toolbar colour of `laxViewport()`, and it never locks the orientation, so an installed product
 * rotates on a tablet.
 */
export function laxWebManifest(
  product: LaxTitledProduct,
  options: LaxWebManifestOptions = {},
): LaxWebManifest {
  const name = laxTitledProductName(product);
  return {
    id: "/",
    name,
    short_name: name,
    ...(options.description ? { description: options.description } : {}),
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: LAX_PAGE_THEME_COLORS.light,
    theme_color: LAX_PAGE_THEME_COLORS.light,
    lang: LAX_LANG,
    icons: options.icons ?? laxManifestIcons(),
  };
}

export type LaxOpenGraphImage = { url: string; width: number; height: number; alt: string };

export type LaxOpenGraph = {
  type?: string;
  siteName?: string;
  locale?: string;
  title?: string;
  description?: string;
  url?: string;
  images?: readonly unknown[];
};

type ImagesOf<Page> = Page extends { images: infer Images } ? Images : never;

/**
 * A page's `openGraph`: the product's name, language and default social card, with the page's own
 * fields on top. Next.js does not merge a page's `openGraph` into its parent's, so a page that
 * sets one would lose the card and the site name; this keeps them. A page with its own images
 * keeps them, and the product card is used only when it has none.
 */
export function laxOpenGraph<Page extends LaxOpenGraph>(
  product: LaxTitledProduct,
  page: Page = {} as Page,
): Omit<Page, "images"> & {
  type: string;
  siteName: string;
  locale: string;
  images: ImagesOf<Page> | LaxOpenGraphImage[];
} {
  const name = laxTitledProductName(product);
  const defaultCard: LaxOpenGraphImage = {
    url: "/opengraph-image",
    width: 1200,
    height: 630,
    alt: name,
  };
  return {
    type: "website",
    siteName: name,
    locale: "en_GB",
    ...page,
    images: (page.images?.length ? page.images : [defaultCard]) as
      | ImagesOf<Page>
      | LaxOpenGraphImage[],
  };
}
