import { getPublicPageCover } from "@/lib/data/http/page-covers.server";
import { afterEach, describe, expect, it, vi } from "vitest";

const PICK = {
  pageKey: "sell",
  imageKey: "covers/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.5, y: 0.5 },
  phoneCrop: null,
  look: "photo",
  creditLotId: null,
  alt: null,
};

function answer(body: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}

afterEach(() => vi.unstubAllGlobals());

describe("getPublicPageCover", () => {
  it("returns the pick of the page asked for", async () => {
    answer({ data: [{ ...PICK, pageKey: "about", imageKey: "covers/about.jpg" }, PICK] });
    expect((await getPublicPageCover("sell"))?.imageKey).toBe("covers/sell.jpg");
  });

  it("returns null when staff chose none for the page", async () => {
    answer({ data: [{ ...PICK, pageKey: "about" }] });
    expect(await getPublicPageCover("sell")).toBeNull();
  });

  it("returns null, not an error, when the read fails or the answer is malformed", async () => {
    answer({}, 500);
    expect(await getPublicPageCover("sell")).toBeNull();
    answer({ data: [{ pageKey: "sell" }] });
    expect(await getPublicPageCover("sell")).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await getPublicPageCover("sell")).toBeNull();
  });
});
