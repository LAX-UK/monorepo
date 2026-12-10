import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { Fragment } from "react";

type NamedProduct = keyof typeof LAX_PRODUCT_NAMES;

/** Where each product's home page is. A product with no address in this environment is left out. */
export type ProductCopyHrefs = Readonly<Partial<Record<NamedProduct, string>>>;

const PRODUCTS = Object.keys(LAX_PRODUCT_NAMES) as NamedProduct[];
const PRODUCT_OF = new Map<string, NamedProduct>(
  PRODUCTS.map((product) => [LAX_PRODUCT_NAMES[product], product]),
);
const NAME_PATTERN = new RegExp(
  `\\b(${PRODUCTS.map((product) => LAX_PRODUCT_NAMES[product]).join("|")})\\b`,
  "g",
);

/**
 * Running copy that names other LAX products. The first mention of each product that has a home
 * page becomes a plain underlined link in the sentence's own size, weight and colour; repeats stay
 * text. The product the page belongs to (`own`) is never linked, and text that already sits inside
 * a link or button (`interactive`) stays plain, so a link never nests in another control.
 */
export function ProductCopy({
  text,
  own,
  hrefs,
  interactive = false,
}: {
  text: string;
  /** The product whose site shows this copy; its own name is not a destination. */
  own: NamedProduct;
  hrefs: ProductCopyHrefs;
  interactive?: boolean;
}) {
  const parts = text.split(NAME_PATTERN);
  if (interactive || parts.length === 1) return <>{text}</>;
  const linked = new Set<NamedProduct>();
  return (
    <>
      {parts.map((part, index) => {
        // The split keeps names at odd indexes, so the index is a stable key here.
        const key = `${index}`;
        const product = index % 2 === 1 ? PRODUCT_OF.get(part) : undefined;
        const href =
          product && product !== own && !linked.has(product) ? hrefs[product] : undefined;
        if (!product || !href) return <Fragment key={key}>{part}</Fragment>;
        linked.add(product);
        return (
          <InlineTextLink key={key} href={href} data-product={product}>
            {part}
          </InlineTextLink>
        );
      })}
    </>
  );
}
