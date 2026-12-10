import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductCopy } from "./product-copy.js";

const HREFS = {
  bid: "https://lax.bid",
  shop: "https://shop.lax.art",
  art: "https://lax.art",
  account: "https://account.lax.bid",
} as const;

const render = (node: React.ReactElement) => renderToStaticMarkup(node);
const NAMED = (product: string, name: string) =>
  `<span data-product="${product}" class="whitespace-nowrap">${name}</span>`;

describe("ProductCopy", () => {
  it("links the first mention of each other product and leaves repeats as marked text", () => {
    const html = render(
      <ProductCopy
        text="Editions in lax shop, sold on lax bid; more in lax shop."
        own="art"
        hrefs={HREFS}
      />,
    );
    expect(html.match(/<a /g)).toHaveLength(2);
    expect(html).toContain('href="https://shop.lax.art"');
    expect(html).toContain('href="https://lax.bid"');
    expect(html.endsWith(`more in ${NAMED("shop", "lax shop")}.`)).toBe(true);
  });

  it("never links the site's own name", () => {
    const html = render(
      <ProductCopy text="Shown on lax art and lax shop." own="art" hrefs={HREFS} />,
    );
    expect(html).toContain(`Shown on ${NAMED("art", "lax art")} and `);
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("marks a product with no address without linking it", () => {
    const html = render(<ProductCopy text="Apply with a lax account." own="art" hrefs={{}} />);
    expect(html).toBe(`Apply with a ${NAMED("account", "lax account")}.`);
  });

  it("stays plain inside a link or button, so links never nest", () => {
    const html = render(<ProductCopy text="Open lax shop" own="art" hrefs={HREFS} interactive />);
    expect(html).toBe(`Open ${NAMED("shop", "lax shop")}`);
    expect(html).not.toContain("<a ");
  });

  it("keeps names and links on one line", () => {
    const html = render(
      <ProductCopy text="lax bid and lax shop" own="art" hrefs={{ bid: "/b" }} />,
    );
    expect(html).toContain('class="whitespace-nowrap"');
    expect(html.match(/whitespace-nowrap/g)).toHaveLength(2);
  });

  it("names the link by the product's own words and marks it for styling", () => {
    const html = render(<ProductCopy text="Use your lax account." own="art" hrefs={HREFS} />);
    expect(html).toContain(">lax account</a>");
    expect(html).toContain('data-product="account"');
  });

  it("does not treat a name followed by admin as a mention", () => {
    const html = render(<ProductCopy text="Ask a lax shop admin." own="art" hrefs={HREFS} />);
    expect(html).toBe("Ask a lax shop admin.");
  });

  it("does not match longer words or other cases", () => {
    const html = render(<ProductCopy text="lax artists and LAX Shop" own="bid" hrefs={HREFS} />);
    expect(html).toBe("lax artists and LAX Shop");
  });
});
