import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/http/authed-fetch.server", () => ({
  authedServerFetch: (...args: unknown[]) => fetcher(...args),
}));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: (_name: string, run: () => unknown) => run(),
}));
const cache = vi.hoisted(() => ({ path: vi.fn(), tag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: cache.path, revalidateTag: cache.tag }));

import {
  clearPageCoverAction,
  lookupCreditLotAction,
  setPageCoverAction,
} from "./page-covers.actions";

const LOT = "6f1c1c34-6f1c-4c34-8f1c-6f1c1c346f1c";
const body = {
  imageKey: "pages/a.jpg",
  focal: { x: 0.5, y: 0.5 },
  phoneCrop: null,
  look: "photo" as const,
  creditLotId: null,
  alt: null,
};

const reply = (status: number, json?: unknown) =>
  new Response(json === undefined ? null : JSON.stringify(json), { status });

beforeEach(() => {
  fetcher.mockReset();
  cache.path.mockReset();
  cache.tag.mockReset();
});
afterEach(() => vi.clearAllMocks());

describe("setPageCoverAction", () => {
  it("refreshes the screen, the public page and the cover tag after a save", async () => {
    fetcher.mockResolvedValue(reply(200, { data: {} }));
    expect(await setPageCoverAction("about", body)).toEqual({ ok: true });
    expect(cache.tag).toHaveBeenCalledWith("page-covers", { expire: 0 });
    expect(cache.path).toHaveBeenCalledWith("/admin/settings/page-pictures");
    expect(cache.path).toHaveBeenCalledWith("/about");
  });

  it.each([
    ["lot_not_found", 404, "creditLot"],
    ["lot_not_sold", 422, "creditLot"],
    ["image_processing", 409, "picture"],
    ["image_not_stored", 422, "picture"],
  ])("puts the reason %s on its field, whatever the status", async (code, status, field) => {
    fetcher.mockResolvedValue(reply(status, { error: "x", code }));
    const result = await setPageCoverAction("sell", body);
    expect(result).toMatchObject({ ok: false, field });
    expect(cache.tag).not.toHaveBeenCalled();
  });

  it("does not guess a field from a status alone", async () => {
    fetcher.mockResolvedValue(reply(404));
    expect(await setPageCoverAction("sell", body)).toEqual({
      ok: false,
      error: "We couldn't save the picture. Try again.",
    });
  });

  it("says who may change pictures when the server refuses the person", async () => {
    fetcher.mockResolvedValue(reply(403));
    expect(await setPageCoverAction("sell", body)).toEqual({
      ok: false,
      error: "Only catalogue editors can change page pictures.",
    });
  });
});

describe("clearPageCoverAction", () => {
  it("refreshes what shows the cover after a removal", async () => {
    fetcher.mockResolvedValue(reply(204));
    expect(await clearPageCoverAction("private_sales")).toEqual({ ok: true });
    expect(cache.path).toHaveBeenCalledWith("/sell/private-sales");
    expect(cache.tag).toHaveBeenCalledWith("page-covers", { expire: 0 });
  });

  it("keeps the picture and says so when the removal fails", async () => {
    fetcher.mockResolvedValue(reply(500));
    expect(await clearPageCoverAction("sell")).toMatchObject({ ok: false });
    expect(cache.tag).not.toHaveBeenCalled();
  });
});

describe("lookupCreditLotAction", () => {
  it("gives back the lot to show", async () => {
    const lot = { id: LOT, title: "Untitled (Blue)", lotNumber: 12, saleName: "Winter sale" };
    fetcher.mockResolvedValue(reply(200, { data: lot }));
    expect(await lookupCreditLotAction(LOT)).toEqual({ ok: true, lot });
    expect(fetcher).toHaveBeenCalledWith(`/admin/page-covers/credit-lots/${LOT}`);
  });

  it("says why a lot cannot be credited", async () => {
    fetcher.mockResolvedValue(reply(422, { error: "x", code: "lot_not_sold" }));
    expect(await lookupCreditLotAction(LOT)).toMatchObject({
      ok: false,
      field: "creditLot",
      error: expect.stringContaining("sold"),
    });
  });
});

describe("inputs that are not what the form sends", () => {
  it("refuses a page that cannot have a picture without calling the API", async () => {
    const wrongPage = "../../users" as never;
    expect(await setPageCoverAction(wrongPage, body)).toMatchObject({ ok: false });
    expect(await clearPageCoverAction(wrongPage)).toMatchObject({ ok: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuses a lot ID that is not one, on the credit lot field, without calling the API", async () => {
    expect(await lookupCreditLotAction("../admin")).toMatchObject({
      ok: false,
      field: "creditLot",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
