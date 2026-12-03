import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { withInRoomOnlyLots } from "./sale-room-mode.js";

const lot = (id: string, saleId: string | null) => ({ id, saleId }) as Lot;
const sale = (id: string, deliveryMode: Sale["deliveryMode"]) => ({ id, deliveryMode }) as Sale;

describe("withInRoomOnlyLots", () => {
  it("tags the lots of an in-room-only sale and leaves online and hybrid lots as they are", async () => {
    const saleRepo = {
      findByIds: vi
        .fn()
        .mockResolvedValue([
          sale("s-room", "onsite"),
          sale("s-web", "online"),
          sale("s-mix", "hybrid"),
        ]),
    };
    const lots = [lot("a", "s-room"), lot("b", "s-web"), lot("c", "s-mix"), lot("d", null)];
    const tagged = await withInRoomOnlyLots(saleRepo, lots);
    expect(tagged.map((l) => l.inRoomOnly)).toEqual([true, undefined, undefined, undefined]);
    expect(tagged[1]).toBe(lots[1]);
    expect(saleRepo.findByIds).toHaveBeenCalledWith(["s-room", "s-web", "s-mix"]);
  });

  it("reads no sale when no lot has one, or when there is no repository", async () => {
    const saleRepo = { findByIds: vi.fn() };
    const lots = [lot("a", null)];
    expect(await withInRoomOnlyLots(saleRepo, lots)).toBe(lots);
    expect(saleRepo.findByIds).not.toHaveBeenCalled();
    expect(await withInRoomOnlyLots(null, [lot("a", "s")])).toHaveLength(1);
  });

  it("returns the same list when no sale is in-room only", async () => {
    const lots = [lot("a", "s-web")];
    const saleRepo = { findByIds: vi.fn().mockResolvedValue([sale("s-web", "online")]) };
    expect(await withInRoomOnlyLots(saleRepo, lots)).toBe(lots);
  });
});
