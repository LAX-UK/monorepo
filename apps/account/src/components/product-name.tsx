import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import { cn } from "@auction/ui";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { Fragment, type ReactNode } from "react";

/** The lax products Account names. */
export type NamedProduct = keyof typeof LAX_PRODUCT_NAMES;

/**
 * Where each product's home page is, for the products this environment offers and has a URL for.
 * Account never links to itself, so it has no entry; a product not offered here is left out.
 */
export type ProductHrefs = Readonly<Partial<Record<Exclude<NamedProduct, "account">, string>>>;

/**
 * A product's name in text: plain, in the surrounding colour and weight. The element only marks
 * the name in the markup (`data-product`) so styling and analytics can find it. It is never a
 * link on its own; `ProductLink` is the one that goes somewhere.
 */
export function ProductName({
  product,
  children,
  className,
}: {
  product: NamedProduct;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span data-product={product} className={cn("whitespace-nowrap", className)}>
      {children}
    </span>
  );
}

/**
 * A product's name as a link to its home page, set inside a sentence: underlined, in the
 * sentence's size, weight and colour. Same tab, because the family shares one sign-in. The
 * accessible name is the product name.
 */
export function ProductLink({ product, href }: { product: NamedProduct; href: string }) {
  return (
    <InlineTextLink href={href} data-product={product} className="whitespace-nowrap">
      {LAX_PRODUCT_NAMES[product]}
    </InlineTextLink>
  );
}

const PRODUCTS = Object.keys(LAX_PRODUCT_NAMES) as NamedProduct[];
const PRODUCT_OF = new Map<string, NamedProduct>(
  PRODUCTS.map((product) => [LAX_PRODUCT_NAMES[product], product]),
);
// A name followed by " admin" ("lax shop admin", "lax bid admin") is a different thing, not a mention
// of the product, so it is left as plain text.
const NAME_PATTERN = new RegExp(
  `\\b(${PRODUCTS.map((product) => LAX_PRODUCT_NAMES[product].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b(?! admin\\b)`,
  "g",
);

/** Which product a full name such as "lax bid" belongs to, if any. */
export function productOfName(name: string): NamedProduct | null {
  return PRODUCT_OF.get(name) ?? null;
}

/** How a block of copy links the products it names. */
export type ProductLinking =
  | { link?: undefined }
  /**
   * The first mention of each product that has a home page becomes a link; repeats stay plain.
   * Pass `interactive` when the text sits inside a link or a button: a link there would nest, so
   * the names stay plain.
   */
  | { link: "first"; hrefs: ProductHrefs; interactive?: boolean };

/** Link the first mention of each product that has a home page; plain names when there are none. */
export function linkFirstMentions(hrefs: ProductHrefs | undefined): ProductLinking {
  return hrefs ? { link: "first", hrefs } : {};
}

/**
 * Plain copy with every full product name ("lax bid", "lax shop", "lax art", "lax account") set
 * as a `ProductName`. Bare words such as "Bid" are left alone, because they are also ordinary
 * words ("Bid on auctions"); name those with `ProductName` directly. With `link: "first"` the
 * first mention of each product in the block is a `ProductLink` instead.
 */
export function ProductText({ text, ...linking }: { text: string } & ProductLinking) {
  const parts = text.split(NAME_PATTERN);
  if (parts.length === 1) return <>{text}</>;
  const linked = new Set<NamedProduct>();
  return (
    <>
      {parts.map((part, index) => {
        const product = index % 2 === 1 ? PRODUCT_OF.get(part) : undefined;
        // The split keeps names at odd indexes, so the index is a stable key here.
        const key = `${index}`;
        if (!product) return <Fragment key={key}>{part}</Fragment>;
        const href =
          linking.link === "first" &&
          !linking.interactive &&
          product !== "account" &&
          !linked.has(product)
            ? linking.hrefs[product]
            : null;
        if (!href) {
          return (
            <ProductName key={key} product={product}>
              {part}
            </ProductName>
          );
        }
        linked.add(product);
        return <ProductLink key={key} product={product} href={href} />;
      })}
    </>
  );
}

/** `ProductText` for a string; anything else (already composed) passes through unchanged. */
export function withProductNames(content: ReactNode, linking: ProductLinking = {}): ReactNode {
  return typeof content === "string" ? <ProductText text={content} {...linking} /> : content;
}
