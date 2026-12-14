import { saleShellDataSchema, saleWithLotsDataSchema } from "@/lib/data/http/sales.schema";
import { describe, expect, it } from "vitest";

const sale = (extra: Record<string, unknown>) => ({
  id: "s1",
  title: "Sale",
  status: "draft",
  deliveryMode: "hybrid",
  startTime: "2026-11-29T18:00:00.000Z",
  endTime: "2026-12-13T19:00:00.000Z",
  ...extra,
});

describe("public sale reads of an ATG-run sale", () => {
  it("show a hybrid sale as online on the sale page and its lots", () => {
    const shell = saleShellDataSchema.parse({ sale: sale({ sellingPlatform: "atg" }) });
    const bundle = saleWithLotsDataSchema.parse({
      sale: sale({ sellingPlatform: "atg" }),
      lots: [],
    });
    expect(shell.sale.deliveryMode).toBe("online");
    expect(bundle.sale.deliveryMode).toBe("online");
  });

  it("leave a LAX sale's format alone", () => {
    const shell = saleShellDataSchema.parse({ sale: sale({ sellingPlatform: "lax" }) });
    expect(shell.sale.deliveryMode).toBe("hybrid");
  });
});

describe("public sale reads of a sale running in the room", () => {
  it("keep the room flag, and leave it off when the API does not send it", () => {
    const running = saleShellDataSchema.parse({ sale: sale({ inRoomNow: true }) });
    const quiet = saleShellDataSchema.parse({ sale: sale({}) });
    expect(running.sale.inRoomNow).toBe(true);
    expect(quiet.sale.inRoomNow).toBeUndefined();
  });
});

describe("public sale reads: the count of open lots", () => {
  it("keeps the API's count, and leaves it out when absent or malformed (never zero)", () => {
    const counted = saleShellDataSchema.parse({ sale: sale({}), openLotCount: 61 });
    const absent = saleShellDataSchema.parse({ sale: sale({}) });
    const bad = saleShellDataSchema.parse({ sale: sale({}), openLotCount: "many" });
    expect(counted.openLotCount).toBe(61);
    expect(absent).not.toHaveProperty("openLotCount");
    expect(bad).not.toHaveProperty("openLotCount");
  });
});
