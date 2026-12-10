import { type LAX_PRODUCT_NAMES, splitProductNames } from "@auction/branding/product-names";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { Fragment } from "react";

type NamedProduct = keyof typeof LAX_PRODUCT_NAMES;

/** Where each product's home page is. A product with no address in this environment is left out. */
export type ProductCopyHrefs = Readonly<Partial<Record<NamedProduct, string>>>;

/**
 * Running copy that names LAX products. Every full name is marked (`data-product`) and never
 * breaks across lines. The first mention of each product that has a home page becomes a plain
 * underlined link in the sentence's own size, weight and colour; repeats stay text. The product
 * the page belongs to (`own`) is never linked, and text that already sits inside a link or button
 * (`interactive`) stays plain, so a link never nests in another control.
 */
export function ProductCopy({
  text,
  own,
  hrefs = {},
  interactive = false,
}: {
  text: string;
  /** The product whose site shows this copy; its own name is not a destination. */
  own: NamedProduct;
  hrefs?: ProductCopyHrefs;
  interactive?: boolean;
}) {
  const segments = splitProductNames(text);
  if (segments.every((segment) => segment.kind === "text")) return <>{text}</>;
  const linked = new Set<NamedProduct>();
  return (
    <>
      {segments.map((segment, index) => {
        // Segments are positional and never reorder, so the index is a stable key here.
        const key = `${index}`;
        if (segment.kind === "text") return <Fragment key={key}>{segment.text}</Fragment>;
        const { product } = segment;
        const href =
          !interactive && product !== own && !linked.has(product) ? hrefs[product] : undefined;
        if (!href) {
          return (
            <span key={key} data-product={product} className="whitespace-nowrap">
              {segment.text}
            </span>
          );
        }
        linked.add(product);
        return (
          <InlineTextLink
            key={key}
            href={href}
            data-product={product}
            className="whitespace-nowrap"
          >
            {segment.text}
          </InlineTextLink>
        );
      })}
    </>
  );
}
