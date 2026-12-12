import { onSaleRow, recentlySoldRow } from "@/lib/sell-pages/sell-proof";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

const lot = (id: string, images: string[] = ["a.jpg"]) => ({ id, images }) as unknown as Lot;

describe("recentlySoldRow", () => {
  it("is one row of four", () => {
    const lots = ["1", "2", "3", "4", "5"].map((id) => lot(id));
    expect(recentlySoldRow(lots).map((l) => l.id)).toEqual(["1", "2", "3", "4"]);
  });

  it("is hidden below four works with a picture", () => {
    expect(recentlySoldRow([lot("1"), lot("2"), lot("3")])).toEqual([]);
    expect(recentlySoldRow([lot("1"), lot("2"), lot("3"), lot("4", [])])).toEqual([]);
    expect(recentlySoldRow([])).toEqual([]);
  });

  it("skips works without a picture to reach four", () => {
    const lots = [lot("1"), lot("bare", []), lot("2"), lot("3"), lot("4")];
    expect(recentlySoldRow(lots).map((l) => l.id)).toEqual(["1", "2", "3", "4"]);
  });
});

describe("onSaleRow", () => {
  it("shows up to four and nothing when nothing is on sale", () => {
    expect(onSaleRow([])).toEqual([]);
    expect(onSaleRow(["1", "2", "3", "4", "5"].map((id) => lot(id)))).toHaveLength(4);
    expect(onSaleRow([lot("1")])).toHaveLength(1);
  });
});
