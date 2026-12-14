import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { withRoomSessions } from "./sale-room-session-tag.js";

const sale = (id: string, status: Sale["status"], deliveryMode: Sale["deliveryMode"]) =>
  ({ id, status, deliveryMode }) as Sale;

function readerOf(running: string[]) {
  return { findRunningSaleIds: vi.fn(async () => new Set(running)) };
}

describe("withRoomSessions", () => {
  it("tags an active hybrid or room sale whose session is running", async () => {
    const reader = readerOf(["h", "r"]);
    const out = await withRoomSessions(reader, [
      sale("h", "active", "hybrid"),
      sale("r", "active", "onsite"),
    ]);
    expect(out.map((s) => s.inRoomNow)).toEqual([true, true]);
    expect(reader.findRunningSaleIds).toHaveBeenCalledWith(["h", "r"]);
  });

  it("leaves a sale without a running session untagged", async () => {
    const out = await withRoomSessions(readerOf([]), [sale("h", "active", "hybrid")]);
    expect(out[0]?.inRoomNow).toBeUndefined();
  });

  it("never reads for online, scheduled or ended sales", async () => {
    const reader = readerOf(["a", "b", "c"]);
    const input = [
      sale("a", "active", "online"),
      sale("b", "scheduled", "hybrid"),
      sale("c", "ended", "onsite"),
    ];
    expect(await withRoomSessions(reader, input)).toBe(input);
    expect(reader.findRunningSaleIds).not.toHaveBeenCalled();
  });

  it("passes sales through when no reader is wired", async () => {
    const input = [sale("h", "active", "hybrid")];
    expect(await withRoomSessions(null, input)).toBe(input);
  });
});
