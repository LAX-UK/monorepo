import type { Lot, LotStatus } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { type WatchedRow, clearEndedWatched, clearedEndedMessage } from "./clear-ended";

const row = (lotId: string, status: LotStatus | null): WatchedRow => ({
  lotId,
  lot: status ? ({ status } as Lot) : null,
});

describe("clearEndedWatched", () => {
  it("removes only the ended lots and leaves upcoming and live ones", async () => {
    const remove = vi.fn(async (_id: string) => true);
    const result = await clearEndedWatched({
      list: async () => [
        row("live", "active"),
        row("gone", "ended"),
        row("later", "upcoming" as LotStatus),
        row("pulled", "cancelled"),
        row("void", "voided"),
        row("orphan", null),
      ],
      remove,
    });
    expect(remove.mock.calls.map(([id]) => id).sort()).toEqual(["gone", "pulled", "void"]);
    expect(result).toEqual({
      ok: true,
      removed: expect.arrayContaining(["gone", "pulled", "void"]),
    });
  });

  it("removes nothing when the list cannot be read", async () => {
    const remove = vi.fn(async (_id: string) => true);
    const result = await clearEndedWatched({ list: async () => null, remove });
    expect(remove).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: false, removed: [], reason: "unreadable" });
  });

  it("reports the lots it did remove when some removals fail, so Undo restores just those", async () => {
    const result = await clearEndedWatched({
      list: async () => [row("a", "ended"), row("b", "ended")],
      remove: async (id) => id === "a",
    });
    expect(result).toEqual({ ok: false, removed: ["a"], reason: "some-failed" });
  });

  it("is a no-op success when nothing has ended", async () => {
    const remove = vi.fn(async (_id: string) => true);
    const result = await clearEndedWatched({ list: async () => [row("live", "active")], remove });
    expect(remove).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, removed: [] });
  });
});

describe("clearedEndedMessage", () => {
  it("says one or many", () => {
    expect(clearedEndedMessage(1)).toBe("1 ended lot removed");
    expect(clearedEndedMessage(3)).toBe("3 ended lots removed");
  });
});
