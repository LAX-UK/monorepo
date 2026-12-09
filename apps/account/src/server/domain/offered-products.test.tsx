import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortfolioNotices } from "../../components/portfolio-notices";
import { createProductPortfolioGateway } from "../infrastructure/product-portfolio-gateway";
import type { ResourceTokenProvider, SessionHandle } from "../ports/portfolio-gateway";
import {
  offeredProductNames,
  offeredProductNamesAny,
  offeredProducts,
  offeredSources,
  productNamesSentence,
  signedInProductNames,
} from "./offered-products";
import { buildSourceNotices, composeSources } from "./portfolio-composition";

const BID_ONLY = {};
const ALL = { shopApiUrl: "https://shop-api.internal" };

describe("offered products", () => {
  it("offers LAX Bid alone until a Shop API is configured", () => {
    expect(offeredSources(BID_ONLY)).toEqual(["bid"]);
    expect(offeredProducts(BID_ONLY)).toEqual(["bid"]);
    expect(offeredProductNames(BID_ONLY)).toBe("LAX Bid");
  });

  it("offers LAX Shop and lax.art together, since they share one API", () => {
    expect(offeredSources(ALL)).toEqual(["bid", "shop"]);
    expect(offeredProducts(ALL)).toEqual(["bid", "shop", "art"]);
    expect(offeredProductNames(ALL)).toBe("LAX Bid, LAX Shop and lax.art");
  });

  it("names where a sign-out reaches, and an either-or list, from the same set", () => {
    expect(signedInProductNames(BID_ONLY)).toBe("LAX Account and LAX Bid");
    expect(signedInProductNames(ALL)).toBe("LAX Account, LAX Bid, LAX Shop and lax.art");
    expect(offeredProductNamesAny(BID_ONLY)).toBe("LAX Bid");
    expect(offeredProductNamesAny(ALL)).toBe("LAX Bid, LAX Shop or lax.art");
  });

  it("lists names the way a sentence does", () => {
    expect(productNamesSentence(["bid"])).toBe("LAX Bid");
    expect(productNamesSentence(["bid", "shop"])).toBe("LAX Bid and LAX Shop");
    expect(productNamesSentence(["bid", "shop", "art"])).toBe("LAX Bid, LAX Shop and lax.art");
  });
});

/** Config to gateway to notices, as the Money and Portfolio pages run it. */
describe("what a person is told, by environment", () => {
  const handle = { sessionId: "sess", record: {} } as unknown as SessionHandle;
  const tokens: ResourceTokenProvider = { tokenFor: async () => "token" };
  afterEach(() => vi.restoreAllMocks());

  async function notices(config: { shopApiUrl?: string }, shopAnswers: boolean) {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("shop-api") && !shopAnswers
        ? new Response("down", { status: 503 })
        : Response.json({ entries: [] }),
    );
    const gateway = createProductPortfolioGateway({
      offered: offeredSources(config),
      apiUrls: {
        bid: "https://bid-api.internal",
        ...(config.shopApiUrl ? { shop: config.shopApiUrl } : {}),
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
