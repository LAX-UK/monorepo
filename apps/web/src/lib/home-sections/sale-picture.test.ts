import { hangLot } from "@/lib/hang/hang-fixtures";
import { parseSaleListRowApiPayload } from "@/lib/sale-list-row";
import { describe, expect, it } from "vitest";
import { lotIdsOf, pickSalePicture } from "./sale-picture";

const cover = { src: "/cover.jpg", alt: "", focal: { x: 0.3, y: 0.6 }, aspect: 1.6 };
const lots = [
  hangLot({ id: "l1", lotNumber: 1, images: ["/l1.jpg"] }),
  hangLot({ id: "l2", lotNumber: 2, images: ["/l2.jpg"] }),
  hangLot({ id: "l3", lotNumber: 3, images: [] }),
];
const base = { cover: null, lots, claimed: new Set<string>() };

describe("pickSalePicture", () => {
  it("prefers the cover, with its focal point", () => {
    expect(pickSalePicture({ ...base, cover })).toEqual({
      kind: "cover",
      src: "/cover.jpg",
      focal: { x: 0.3, y: 0.6 },
      aspect: 1.6,
    });
  });

  it("falls back to a photographed lead lot", () => {
    expect(pickSalePicture(base).kind).toBe("lot");
  });

  it("leads with a featured lot", () => {
    expect(pickSalePicture({ ...base, featuredLotIds: ["l2"] })).toMatchObject({
      kind: "lot",
      lotId: "l2",
    });
  });

  it("skips lots the page has placed, so each lot appears once", () => {
    const picture = pickSalePicture({ ...base, featuredLotIds: ["l2"], claimed: new Set(["l2"]) });
    expect(picture).toMatchObject({ kind: "lot", lotId: "l1" });
  });

  it("is none when no free lot has a photograph", () => {
    expect(pickSalePicture({ ...base, claimed: new Set(["l1", "l2"]) })).toEqual({ kind: "none" });
    expect(pickSalePicture({ ...base, lots: [] })).toEqual({ kind: "none" });
  });
});

describe("pickSalePicture: draft-on-LAX lots", () => {
  const sale = {
    id: "s1",
    title: "Sale",
    status: "scheduled",
    deliveryMode: "online",
    startTime: "2026-04-09T10:00:00Z",
    endTime: "2026-04-16T18:00:00Z",
    coverImages: [],
    buyerPremiumRate: "0",
    createdAt: "2026-04-09T10:00:00Z",
    updatedAt: "2026-04-09T10:00:00Z",
  };
  const draftLot = { id: "d1", lotNumber: 1, title: "Lot", status: "draft", images: ["/d1.jpg"] };
  const picture = (lot: Record<string, unknown>) =>
    pickSalePicture({
      cover: null,
      lots: parseSaleListRowApiPayload({ sale, lots: [lot], lotCount: 1 }).lots,
      claimed: new Set<string>(),
    });

  it("uses the photo of an ATG-run lot that is draft on LAX", () => {
    expect(picture({ ...draftLot, atgSaleState: "live" })).toEqual({
      kind: "lot",
      src: "/d1.jpg",
      lotId: "d1",
    });
  });

  it("still ignores a non-ATG draft lot", () => {
    expect(picture(draftLot)).toEqual({ kind: "none" });
  });
});

describe("lotIdsOf", () => {
  it("names the lots the pictures took, and only those", () => {
    expect(
      lotIdsOf([
        { kind: "lot", src: "/a.jpg", lotId: "a" },
        { kind: "cover", src: "/c.jpg", focal: { x: 0.5, y: 0.5 }, aspect: 1 },
        { kind: "none" },
      ]),
    ).toEqual(["a"]);
  });
});
