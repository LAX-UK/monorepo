import { describe, expect, it } from "vitest";
import {
  buildAccountProducts as build,
  buildProductHrefs,
  productsInCardOrder,
} from "./account-products.vm";

const ALL = ["bid", "shop", "art"] as const;
const buildAccountProducts = (config: Parameters<typeof build>[0]) => build(config, ALL);

describe("buildAccountProducts", () => {
  it("lists lax art, lax shop and lax bid in family order with their configured URLs", () => {
    const products = buildAccountProducts({
      bidPublicUrl: "https://lax.bid",
      shopPublicUrl: "https://shop.lax.bid",
      laxArtPublicUrl: "https://lax.art",
    });
    expect(products.map((p) => [p.id, p.name, p.href])).toEqual([
      ["art", "lax art", "https://lax.art"],
      ["shop", "lax shop", "https://shop.lax.bid"],
      ["bid", "lax bid", "https://lax.bid"],
    ]);
  });

  it("skips products without a configured URL", () => {
    expect(buildAccountProducts({ laxArtPublicUrl: "https://lax.art" }).map((p) => p.id)).toEqual([
      "art",
    ]);
    expect(buildAccountProducts({})).toEqual([]);
  });

  it("leaves out a product that is not offered, even when its URL is configured", () => {
    const config = { bidPublicUrl: "https://lax.bid", shopPublicUrl: "https://shop.lax.bid" };
    expect(build(config, ["bid"]).map((p) => p.id)).toEqual(["bid"]);
  });

  it("orders names the way the cards are ordered", () => {
    expect(productsInCardOrder(["bid", "shop", "art"])).toEqual(["art", "shop", "bid"]);
    expect(productsInCardOrder(["bid"])).toEqual(["bid"]);
  });

  it("gives each product's home page for linking its name, only for products shown as cards", () => {
    const products = build(
      { bidPublicUrl: "https://lax.bid", shopPublicUrl: "https://shop.lax.bid" },
      ["bid"],
    );
    expect(buildProductHrefs(products)).toEqual({ bid: "https://lax.bid" });
    expect(buildProductHrefs([])).toEqual({});
  });
});
