import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortfolioNotices } from "../../components/portfolio-notices";
import { createProductPortfolioGateway } from "../infrastructure/product-portfolio-gateway";
import type { ResourceTokenProvider, SessionHandle } from "../ports/portfolio-gateway";
import {
  acrossProducts,
  productNamesSentence,
  resolveOfferedProducts,
  sharedByProducts,
  signedInProductNames,
} from "./offered-products";
import { buildSourceNotices, composeSources } from "./portfolio-composition";

const BID_ONLY = resolveOfferedProducts(["bid"]);
const ALL = resolveOfferedProducts(["bid", "shop", "art"]);
const SHOP_API = "https://shop-api.internal";

describe("offered products", () => {
  it("derives the sources from the offered products", () => {
    expect(resolveOfferedProducts(["bid"]).sources).toEqual(["bid"]);
    expect(resolveOfferedProducts(["bid", "shop", "art"]).sources).toEqual(["bid", "shop"]);
    expect(resolveOfferedProducts(["bid", "art"]).sources).toEqual(["bid", "shop"]);
  });

  it("lists names the way a sentence does, for one, two and three products", () => {
    expect(productNamesSentence(["bid"])).toBe("LAX Bid");
    expect(productNamesSentence(["bid", "shop"])).toBe("LAX Bid and LAX Shop");
    expect(productNamesSentence(["bid", "shop", "art"])).toBe("LAX Bid, LAX Shop and lax.art");
    expect(productNamesSentence(["bid", "shop", "art"], "or")).toBe("LAX Bid, LAX Shop or lax.art");
  });

  it("says across only for two or more products, and shared by or used by likewise", () => {
    expect(acrossProducts(["bid"])).toBe("on LAX Bid");
    expect(acrossProducts(["bid", "shop"])).toBe("across LAX Bid and LAX Shop");
    expect(sharedByProducts(["bid"])).toBe("used by LAX Bid");
    expect(sharedByProducts(["bid", "shop", "art"])).toBe(
      "shared by LAX Bid, LAX Shop and lax.art",
    );
  });

  it("names where a sign-out reaches", () => {
    expect(signedInProductNames(["bid"])).toBe("LAX Account and LAX Bid");
    expect(signedInProductNames(["bid", "shop", "art"])).toBe(
      "LAX Account, LAX Bid, LAX Shop and lax.art",
    );
  });
});

/** Config to gateway to notices, as the Money and Portfolio pages run it. */
describe("what a person is told, by environment", () => {
  const handle = { sessionId: "sess", record: {} } as unknown as SessionHandle;
  const tokens: ResourceTokenProvider = { tokenFor: async () => "token" };
  afterEach(() => vi.restoreAllMocks());

  async function notices(offered: typeof ALL, shopAnswers: boolean) {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("shop-api") && !shopAnswers
        ? new Response("down", { status: 503 })
        : Response.json({ entries: [] }),
    );
    const gateway = createProductPortfolioGateway({
      offered: offered.sources,
      apiUrls: {
        bid: "https://bid-api.internal",
        ...(offered.sources.includes("shop") ? { shop: SHOP_API } : {}),
      },
      tokens,
      fetchImpl: fetchImpl as never,
      timeoutMs: 50,
    });
    const composed = composeSources(await gateway.readMoney(handle));
    const built = buildSourceNotices(composed, "money");
    const html = renderToStaticMarkup(<PortfolioNotices notices={built} retryHref="/money" />);
    const text = html.replace(/<[^>]*>/g, "");
    return { composed, built, html, text, calls: fetchImpl.mock.calls.length };
  }

  it("shows no warning and no retry when only LAX Bid is offered", async () => {
    const { composed, built, html, calls } = await notices(BID_ONLY, false);
    expect(built).toEqual([]);
    expect(composed.complete).toBe(true);
    expect(composed.unavailable).toEqual([]);
    expect(html).toBe("");
    expect(calls).toBe(1);
  });

  it("still warns, with a retry, when an offered Shop does not answer", async () => {
    const { composed, text } = await notices(ALL, false);
    expect(composed.unavailable).toEqual(["shop"]);
    expect(composed.complete).toBe(false);
    expect(text).toContain("LAX Shop and lax.art money details are unavailable right now");
    expect(text).toContain("Try again");
  });

  it("shows nothing when every offered product answers", async () => {
    const { composed, html } = await notices(ALL, true);
    expect(composed.complete).toBe(true);
    expect(html).toBe("");
  });
});
