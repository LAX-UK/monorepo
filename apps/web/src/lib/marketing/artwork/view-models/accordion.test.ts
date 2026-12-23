import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { mapLotToAccordionBlocks } from "./accordion";

const lot = (over: Partial<Lot> = {}): Lot =>
  ({
    id: "l1",
    title: "Screenprint",
    marketingDetails: { estimate: { low: "4500", high: "6500", currency: "GBP" } },
    ...over,
  }) as unknown as Lot;

const estimate = (blocks: ReturnType<typeof mapLotToAccordionBlocks>) =>
  blocks.find((b) => b.content?.includes("4,500"));

describe("mapLotToAccordionBlocks estimate", () => {
  it("shows the estimate for a lot LAX runs", () => {
    expect(estimate(mapLotToAccordionBlocks(lot(), null))?.hidden).toBe(false);
  });

  it("hides it for a lot run on ATG, whose panel already shows it", () => {
    const block = estimate(mapLotToAccordionBlocks(lot({ atgSaleState: "live" }), null));
    expect(block?.hidden).toBe(true);
    expect(block?.content).toBe("£4,500 – £6,500");
  });
});
