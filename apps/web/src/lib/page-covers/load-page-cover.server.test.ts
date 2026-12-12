import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/http/server-api-base", () => ({ getServerApiBase: () => "http://api.test" }));
vi.mock("@/lib/media/resolve-media-src", () => ({
  resolveMediaSrc: (key: string) => `https://media.test/${key}`,
}));
const getPublicLotById = vi.fn();
vi.mock("@/lib/data/http/public-catalogue.server", () => ({
  getPublicLotById: (id: string) => getPublicLotById(id),
}));

const { loadPageCover } = await import("./load-page-cover.server");

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const pick = (over: Record<string, unknown> = {}) => ({
  pageKey: "about",
  imageKey: "covers/about.jpg",
  width: 3000,
  height: 2000,
  focal: { x: 0.5, y: 0.5 },
  phoneCrop: null,
  look: "photo",
  creditLotId: null,
  alt: "A gallery wall",
  ...over,
});

beforeEach(() => {
  fetchMock.mockReset();
  getPublicLotById.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("loadPageCover", () => {
  it("is plain when staff chose nothing for the page", async () => {
    fetchMock.mockResolvedValue(json({ data: [pick({ pageKey: "private_sales" })] }));
    expect(await loadPageCover("about")).toEqual({ look: "plain" });
  });

  it("reads the picks through the page-covers tag", async () => {
    fetchMock.mockResolvedValue(json({ data: [pick()] }));
    await loadPageCover("about");
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://api.test/page-covers");
    expect(init.next.tags).toEqual(["page-covers"]);
  });

  it("returns the staff pick with its look and description", async () => {
    fetchMock.mockResolvedValue(json({ data: [pick()] }));
    expect(await loadPageCover("about")).toEqual({
      look: "photo",
      src: "https://media.test/covers/about.jpg",
      alt: "A gallery wall",
      credit: null,
    });
  });

  it("credits a sold lot with its price and a link to its page", async () => {
    fetchMock.mockResolvedValue(json({ data: [pick({ creditLotId: "lot-9", alt: null })] }));
    getPublicLotById.mockResolvedValue({
      id: "lot-9",
      title: "Blue Study",
      lotNumber: 4,
      status: "ended",
      hasWinner: true,
      currentPrice: "1200.00",
      marketingDetails: {},
    });
    const cover = await loadPageCover("about");
    expect(cover).toMatchObject({
      look: "photo",
      credit: { href: "/lot/blue-study/lot-9" },
    });
    expect(cover.look !== "plain" && cover.credit?.text).toContain("Lot 4 · Blue Study · Sold for");
    expect(cover.look !== "plain" && cover.credit?.text).toContain("1,200");
  });

  it("drops the credit when the lot did not sell", async () => {
    fetchMock.mockResolvedValue(json({ data: [pick({ creditLotId: "lot-9" })] }));
    getPublicLotById.mockResolvedValue({
      id: "lot-9",
      title: "Blue Study",
      lotNumber: 4,
      status: "ended",
      hasWinner: false,
      currentPrice: "0",
      marketingDetails: {},
    });
    expect(await loadPageCover("about")).toMatchObject({ look: "photo", credit: null });
  });

  it("keeps the cover when the credit lot cannot be read", async () => {
    fetchMock.mockResolvedValue(json({ data: [pick({ creditLotId: "lot-9" })] }));
    getPublicLotById.mockRejectedValue(new Error("down"));
    expect(await loadPageCover("about")).toMatchObject({ look: "photo", credit: null });
  });

  it("is plain when the API answers with an error or with something unreadable", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 500));
    expect(await loadPageCover("about")).toEqual({ look: "plain" });
    fetchMock.mockResolvedValueOnce(json({ data: "nope" }));
    expect(await loadPageCover("about")).toEqual({ look: "plain" });
  });

  it("is plain, and never throws, when the request fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("network"));
    expect(await loadPageCover("about")).toEqual({ look: "plain" });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
