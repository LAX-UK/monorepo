/**
 * The LAX social card (Open Graph and Twitter image): the product's existing lockup on the brand
 * paper, with the page title set in Montserrat (UX audit IDS-27, IDS-28).
 *
 * Framework-free. `laxOgImage()` returns the card as a plain element tree that `next/og`'s
 * `ImageResponse` (Satori) draws as it is, so every product draws the same card:
 *
 * ```ts
 * const card = laxOgImage("shop", { title: "Prints" });
 * return new ImageResponse(card.element as unknown as ReactElement, {
 *   ...card.size,
 *   fonts: await loadLaxOgFonts(), // from "@auction/branding/og-fonts" (Node.js runtime)
 * });
 * ```
 *
 * The lockup is drawn from the same paths as `public/lockups/`, unchanged: lax.art keeps its own
 * lockup and ".ART" tag.
 */

import { BRAND_FONTS, BRAND_SURFACES, type LaxBrandProduct } from "./brand-identity.js";
import { laxLockup, laxLockupSvg } from "./lockup/lockup.js";
import { productPageTitle } from "./page-metadata.js";
import { LAX_PRODUCT_NAMES } from "./product-names.js";

/** Card size, 1.91:1, the size every social network crops to. */
export const LAX_OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;
export const LAX_OG_IMAGE_CONTENT_TYPE = "image/png" as const;

/**
 * The one face on the card: a static Montserrat instance, because Satori reads neither WOFF2
 * nor variable fonts. The file is `og-fonts/<file>` in this package; `@auction/branding/og-fonts`
 * loads it.
 */
export const LAX_OG_FONT = {
  name: BRAND_FONTS.primary,
  weight: 600,
  style: "normal",
  file: "montserrat-latin-600.ttf",
} as const;

/** Text colours on the paper: `--lax-fg` and `--lax-muted` in light. */
const INK = "#181a1a";
const MUTED = "#5b5e5e";
const PADDING = 80;
const LOCKUP_HEIGHT = { withText: 96, alone: 160 } as const;
const TITLE_MAX_CHARS = 90;
const DESCRIPTION_MAX_CHARS = 160;

type Style = Readonly<Record<string, string | number>>;

/** One node of the card, in the element shape Satori draws. */
export type LaxOgNode = {
  type: "div" | "img";
  props: {
    style?: Style;
    src?: string;
    width?: number;
    height?: number;
    alt?: string;
    children?: string | LaxOgNode | readonly LaxOgNode[];
  };
};

export type LaxOgImageOptions = {
  /** The page name, as in its tab title without the product. Leave out for the product's card. */
  title?: string;
  /** One line under the title. */
  description?: string;
};

export type LaxOgImage = {
  size: typeof LAX_OG_IMAGE_SIZE;
  contentType: typeof LAX_OG_IMAGE_CONTENT_TYPE;
  /** The image's text alternative: "Prints · lax shop", or the lockup's name. */
  alt: string;
  element: LaxOgNode;
};

function clip(text: string, max: number): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

function lockupNode(product: LaxBrandProduct, height: number): LaxOgNode {
  const lockup = laxLockup(product);
  const width = Math.round((lockup.width / lockup.height) * height);
  return {
    type: "img",
    props: {
      src: svgDataUri(laxLockupSvg(product, "light")),
      width,
      height,
      alt: LAX_PRODUCT_NAMES[product],
      style: { width, height },
    },
  };
}

function textNode(text: string, style: Style): LaxOgNode {
  return { type: "div", props: { style: { display: "flex", ...style }, children: text } };
}

/** A product's social card, or a page's card when it has a title. */
export function laxOgImage(product: LaxBrandProduct, options: LaxOgImageOptions = {}): LaxOgImage {
  const title = options.title ? clip(options.title, TITLE_MAX_CHARS) : "";
  const description = options.description ? clip(options.description, DESCRIPTION_MAX_CHARS) : "";
  const hasText = title !== "" || description !== "";
  const text: LaxOgNode[] = [];
  if (title) {
    text.push(textNode(title, { fontSize: 64, lineHeight: 1.1, color: INK, maxWidth: 1040 }));
  }
  if (description) {
    text.push(
      textNode(description, { fontSize: 30, lineHeight: 1.35, color: MUTED, maxWidth: 1040 }),
    );
  }

  const element: LaxOgNode = {
    type: "div",
    props: {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: hasText ? "space-between" : "center",
        alignItems: hasText ? "flex-start" : "center",
        padding: PADDING,
        backgroundColor: BRAND_SURFACES.paper,
        color: INK,
        fontFamily: LAX_OG_FONT.name,
        fontWeight: LAX_OG_FONT.weight,
      },
      children: hasText
        ? [
            lockupNode(product, LOCKUP_HEIGHT.withText),
            {
              type: "div",
              props: {
                style: { display: "flex", flexDirection: "column", gap: 24 },
                children: text,
              },
            },
          ]
        : [lockupNode(product, LOCKUP_HEIGHT.alone)],
    },
  };

  return {
    size: LAX_OG_IMAGE_SIZE,
    contentType: LAX_OG_IMAGE_CONTENT_TYPE,
    alt: title ? productPageTitle(product, title) : LAX_PRODUCT_NAMES[product],
    element,
  };
}
