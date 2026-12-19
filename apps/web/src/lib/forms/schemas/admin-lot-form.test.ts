import { toDatetimeFormString } from "@auction/ui/lib/datetime";
import { describe, expect, it } from "vitest";
import { UNREADABLE_AMOUNT_MESSAGE } from "../money-field";
import {
  type AdminLotFormValues,
  adminLotFormValuesSchema,
  buildAdminLotFormSchema,
  formValuesToImageAltsPatch,
  safeParseCreateLotFromForm,
  safeParseUpdateLotFromForm,
} from "./admin-lot-form";

const saleId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const base: AdminLotFormValues = {
  title: "Lot",
  description: "",
  medium: "",
  dimensions: "",
  photoIncludesFrame: false,
  framedWidthCm: "",
  framedHeightCm: "",
  sellerLegalEntityId: "7f3ed11b-257a-4fc1-a916-4723c8417c5e",
  categoryIds: ["7f3ed11b-257a-4fc1-a916-4723c8417c5e"],
  saleId,
  auctionType: "english",
  startingPrice: "1.00",
  reservePrice: "",
  buyNowPrice: "",
  buyerPremiumRate: "",
  minBidIncrement: "",
  autoBidStepMin: "",
  autoBidStepMax: "",
  autoBidStepPresetsCsv: "",
  dutchDecrementAmount: "",
  dutchDecrementIntervalMs: "60000",
  images: [],
  imageAlts: [],
  timeZone: "Europe/London",
  startTime: "2026-05-05T10:00",
  endTime: "2026-05-06T10:00",
};

describe("adminLotFormValuesSchema auction type rules", () => {
  it("passes english without dutch fields", () => {
    const parsed = adminLotFormValuesSchema.safeParse({
      ...base,
      auctionType: "english",
      dutchDecrementAmount: "",
      dutchDecrementIntervalMs: "",
    });
    expect(parsed.success).toBe(true);
  });

  it("fails dutch when decrement fields are missing", () => {
    const parsed = adminLotFormValuesSchema.safeParse({
      ...base,
      auctionType: "dutch",
      dutchDecrementAmount: "",
      dutchDecrementIntervalMs: "",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const paths = parsed.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("dutchDecrementAmount");
      expect(paths).toContain("dutchDecrementIntervalMs");
    }
  });

  it("fails buy_it_now when buy now price is missing", () => {
    const parsed = adminLotFormValuesSchema.safeParse({
      ...base,
      auctionType: "buy_it_now",
      buyNowPrice: "",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((i) => i.path.includes("buyNowPrice"))).toBe(true);
    }
  });

  it("fails buy_it_now when buy now is below list price", () => {
    const parsed = adminLotFormValuesSchema.safeParse({
      ...base,
      auctionType: "buy_it_now",
      startingPrice: "100.00",
      buyNowPrice: "50.00",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((i) => i.path.includes("buyNowPrice"))).toBe(true);
    }
  });
});

describe("safeParseCreateLotFromForm", () => {
  it("requires a sale assignment", () => {
    const parsed = safeParseCreateLotFromForm({ ...base, saleId: "" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.path.includes("saleId"))).toBe(true);
    }
  });

  it("accepts a valid sale id", () => {
    const parsed = safeParseCreateLotFromForm(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.saleId).toBe(saleId);
    }
  });
});

describe("safeParseUpdateLotFromForm", () => {
  it("includes saleId in the update payload", () => {
    const nextSaleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const parsed = safeParseUpdateLotFromForm({ ...base, saleId: nextSaleId });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.saleId).toBe(nextSaleId);
    }
  });
});

describe("buildAdminLotFormSchema", () => {
  it("rejects online lot schedule outside the sale window", () => {
    const saleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const salesById = new Map([
      [
        saleId,
        {
          id: saleId,
          deliveryMode: "online" as const,
          startTime: new Date("2026-06-01T10:00:00Z"),
          endTime: new Date("2026-06-07T18:00:00Z"),
        },
      ],
    ]);
    const schema = buildAdminLotFormSchema(salesById);
    const parsed = schema.safeParse({
      ...base,
      saleId,
      startTime: "2026-05-31T10:00",
      endTime: "2026-06-03T18:00",
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts lot schedule when form minute matches sale start despite sub-minute drift", () => {
    const assignSaleId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const saleStart = new Date("2026-06-01T10:00:00Z");
    const saleWithSeconds = new Date(saleStart.getTime() + 30_000);
    const salesById = new Map([
      [
        assignSaleId,
        {
          id: assignSaleId,
          deliveryMode: "online" as const,
          startTime: saleWithSeconds,
          endTime: new Date("2026-06-07T18:00:00Z"),
        },
      ],
    ]);
    const schema = buildAdminLotFormSchema(salesById);
    const parsed = schema.safeParse({
      ...base,
      saleId: assignSaleId,
      startTime: toDatetimeFormString(saleStart),
      endTime: "2026-06-03T18:00",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("lot type in a room sale", () => {
  const roomSale = (deliveryMode: "hybrid" | "online") =>
    new Map([
      [
        saleId,
        {
          id: saleId,
          deliveryMode,
          startTime: new Date("2026-06-01T10:00:00Z"),
          endTime: new Date("2026-06-07T18:00:00Z"),
        },
      ],
    ]);
  const values = { ...base, auctionType: "buy_it_now" as const, buyNowPrice: "100.00" };
  const window = { startTime: "2026-06-01T11:00", endTime: "2026-06-03T18:00" };

  it("refuses Buy now on the lot type field when the sale is hybrid", () => {
    const parsed = buildAdminLotFormSchema(roomSale("hybrid")).safeParse({ ...values, ...window });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const issue = parsed.error.issues.find((i) => i.path[0] === "auctionType");
      expect(issue?.message).toContain("onsite or hybrid sale");
    }
  });

  it("saves an unrelated edit of a lot already saved as Buy now in a hybrid sale", () => {
    const saved = { auctionType: "buy_it_now" as const, saleId };
    const parsed = buildAdminLotFormSchema(roomSale("hybrid"), saved).safeParse({
      ...values,
      ...window,
      title: "Renamed",
    });
    expect(parsed.success).toBe(true);
  });

  it("still refuses changing a saved lot to Buy now, or moving it into the hybrid sale", () => {
    const toBuyNow = buildAdminLotFormSchema(roomSale("hybrid"), {
      auctionType: "english",
      saleId,
    }).safeParse({ ...values, ...window });
    expect(toBuyNow.success).toBe(false);
    const moved = buildAdminLotFormSchema(roomSale("hybrid"), {
      auctionType: "buy_it_now",
      saleId: null,
    }).safeParse({ ...values, ...window });
    expect(moved.success).toBe(false);
  });

  it("allows Buy now when the sale is online", () => {
    const parsed = buildAdminLotFormSchema(roomSale("online")).safeParse({ ...values, ...window });
    expect(parsed.success).toBe(true);
  });
});

describe("formValuesToImageAltsPatch", () => {
  it("trims alts and preserves image order", () => {
    expect(
      formValuesToImageAltsPatch({
        ...base,
        images: ["lot/a.jpg", "lot/b.jpg"],
        imageAlts: [" Front view ", "Back view"],
      }),
    ).toEqual({ imageAlts: ["Front view", "Back view"] });
  });

  it("returns null when all alts are blank", () => {
    expect(
      formValuesToImageAltsPatch({
        ...base,
        images: ["lot/a.jpg"],
        imageAlts: ["   "],
      }),
    ).toEqual({ imageAlts: null });
  });
});

describe("framed size", () => {
  it("sends the framed size as numbers with the frame toggle", () => {
    const parsed = safeParseCreateLotFromForm({
      ...base,
      photoIncludesFrame: true,
      framedWidthCm: "62.5",
      framedHeightCm: "82,5",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).toMatchObject({
      photoIncludesFrame: true,
      framedWidthCm: 62.5,
      framedHeightCm: 82.5,
    });
  });

  it("leaves the size out of a new lot that has none, and clears it on an update", () => {
    const created = safeParseCreateLotFromForm(base);
    expect(created.success && created.data).not.toHaveProperty("framedWidthCm");
    const updated = safeParseUpdateLotFromForm(base);
    expect(updated.success && updated.data).toMatchObject({
      photoIncludesFrame: false,
      framedWidthCm: null,
      framedHeightCm: null,
    });
  });

  it("asks for both sides, and for a real size", () => {
    const half = adminLotFormValuesSchema.safeParse({ ...base, framedWidthCm: "60" });
    expect(half.success).toBe(false);
    expect(!half.success && half.error.issues.map((issue) => issue.path[0])).toContain(
      "framedHeightCm",
    );
    const bad = adminLotFormValuesSchema.safeParse({
      ...base,
      framedWidthCm: "wide",
      framedHeightCm: "80",
    });
    expect(!bad.success && bad.error.issues.map((issue) => issue.path[0])).toContain(
      "framedWidthCm",
    );
  });
});

describe("lot form amounts that are not amounts", () => {
  const message = UNREADABLE_AMOUNT_MESSAGE;
  const messagesFor = (field: string, value: string) =>
    adminLotFormValuesSchema
      .safeParse({ ...base, [field]: value })
      .error?.issues.filter((i) => i.path[0] === field)
      .map((i) => i.message);

  it.each([
    "reservePrice",
    "buyNowPrice",
    "minBidIncrement",
    "autoBidStepMin",
    "autoBidStepMax",
    "dutchDecrementAmount",
  ])("refuses the unreadable marker on optional %s, and accepts none", (field) => {
    expect(messagesFor(field, "?")).toEqual([message]);
    expect(messagesFor(field, "")).toBeUndefined();
    expect(messagesFor(field, "1000.50")).toBeUndefined();
  });

  it("refuses the unreadable marker on the required starting price", () => {
    expect(messagesFor("startingPrice", "?")).toEqual([message]);
    expect(messagesFor("startingPrice", "1000.50")).toBeUndefined();
  });
});
