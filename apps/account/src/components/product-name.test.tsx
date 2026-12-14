// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  ProductLink,
  ProductName,
  ProductText,
  productOfName,
  withProductNames,
} from "./product-name";

const HREFS = {
  bid: "https://lax.bid",
  shop: "https://shop.lax.art",
  art: "https://lax.art",
} as const;

afterEach(cleanup);

describe("ProductName", () => {
  it("marks a product's name and adds no colour or weight", () => {
    const html = renderToStaticMarkup(<ProductName product="bid">lax bid</ProductName>);
    expect(html).toBe('<span data-product="bid" class="whitespace-nowrap">lax bid</span>');
  });

  it("keeps a caller's class", () => {
    const html = renderToStaticMarkup(
      <ProductName product="art" className="text-sm">
        lax art
      </ProductName>,
    );
    expect(html).toBe('<span data-product="art" class="whitespace-nowrap text-sm">lax art</span>');
  });
});

describe("ProductText", () => {
  it("marks every full product name in a sentence and leaves the rest as text", () => {
    const html = renderToStaticMarkup(
      <ProductText text="Shared with lax bid, lax shop and lax art." />,
    );
    expect(html).toBe(
      'Shared with <span data-product="bid" class="whitespace-nowrap">lax bid</span>, ' +
        '<span data-product="shop" class="whitespace-nowrap">lax shop</span> and <span data-product="art" class="whitespace-nowrap">lax art</span>.',
    );
  });

  it('leaves the admin tools alone: "lax shop admin" is not a mention of lax shop', () => {
    expect(
      renderToStaticMarkup(<ProductText text="Ask a lax shop admin or a lax bid admin." />),
    ).toBe("Ask a lax shop admin or a lax bid admin.");
  });

  it("leaves bare words, other cases and longer words alone", () => {
    expect(renderToStaticMarkup(<ProductText text="Bid on auctions" />)).toBe("Bid on auctions");
    expect(renderToStaticMarkup(<ProductText text="LAX Bid and lax artists" />)).toBe(
      "LAX Bid and lax artists",
    );
  });

  it("knows which product a full name belongs to", () => {
    expect(productOfName("lax account")).toBe("account");
    expect(productOfName("lax art")).toBe("art");
    expect(productOfName("Bid")).toBeNull();
    expect(productOfName("LAX Bid")).toBeNull();
  });
});

describe("ProductText with link: first", () => {
  it("links the first mention of each product and leaves repeats plain", () => {
    render(
      <p>
        <ProductText
          text="lax bid, lax shop and lax art; then lax bid and lax art again."
          link="first"
          hrefs={HREFS}
        />
      </p>,
    );
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["lax bid", "https://lax.bid"],
      ["lax shop", "https://shop.lax.art"],
      ["lax art", "https://lax.art"],
    ]);
    expect(document.querySelectorAll("span[data-product]")).toHaveLength(2);
  });

  it("gives plain text for a product with no URL", () => {
    render(<ProductText text="lax shop and lax bid" link="first" hrefs={{ bid: HREFS.bid }} />);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["lax bid"]);
    expect(document.querySelector('span[data-product="shop"]')?.textContent).toBe("lax shop");
  });

  it("never links a product's own name on its own site", () => {
    // Account has no entry in the offered products, so its own name is plain.
    render(<ProductText text="Sign in to lax account" link="first" hrefs={HREFS} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.querySelector('span[data-product="account"]')?.textContent).toBe("lax account");
  });

  it("links nothing unless asked to", () => {
    render(<ProductText text="lax bid and lax shop" />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders no link inside a link or a button when told the text is interactive", () => {
    const { container } = render(
      <div>
        <a href="/somewhere">
          {withProductNames("lax bid and lax shop", {
            link: "first",
            hrefs: HREFS,
            interactive: true,
          })}
        </a>
        <button type="button">
          {withProductNames("lax art", { link: "first", hrefs: HREFS, interactive: true })}
        </button>
      </div>,
    );
    expect(container.querySelectorAll("a a, button a, a button").length).toBe(0);
    expect(container.querySelectorAll("a").length).toBe(1);
    expect(container.querySelectorAll("[data-product]").length).toBe(3);
  });

  it("passes composed content through unchanged", () => {
    const node = <b>composed</b>;
    expect(withProductNames(node, { link: "first", hrefs: HREFS })).toBe(node);
  });
});

describe("ProductLink", () => {
  it("is named after the product, goes to its home page in the same tab and keeps the sentence's type", () => {
    render(<ProductLink product="shop" href="https://shop.lax.art" />);
    const link = screen.getByRole("link", { name: "lax shop" });
    expect(link.getAttribute("href")).toBe("https://shop.lax.art");
    expect(link.hasAttribute("target")).toBe(false);
    expect(link.className).toContain("underline");
    expect(link.className).toContain("lax-focus");
    expect(link.className).not.toMatch(/font-medium|text-lax-ui|inline-flex/);
  });
});
