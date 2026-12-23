import { type InRoomActionInput, resolveInRoomAction } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  inRoomAsksToCall,
  inRoomBarLabel,
  inRoomControlLabel,
  inRoomStandingOf,
  inRoomStateLine,
} from "./in-room-controls";
import { LOT_ACTION_SURFACE } from "./lot-action-surface";

function action(over: Partial<InRoomActionInput> = {}) {
  return resolveInRoomAction({
    lifecycle: "inRoomUpcoming",
    signedIn: true,
    registrationRequired: true,
    registration: "approved",
    identityVerified: true,
    absenteeMax: null,
    telephone: "none",
    format: { money: (amount) => `£${amount}` },
    ...over,
  });
}

describe("the in-room phone bar label", () => {
  it.each([
    ["signed out", { signedIn: false }, "Sign in"],
    ["not registered", { registration: "none" as const }, "Register"],
    ["identity not verified", { identityVerified: false }, "Verify"],
    ["ready", {}, "Absentee bid"],
    ["an absentee bid set", { absenteeMax: "3000.00" }, "Change"],
    [
      "a line held once the sale has started",
      { saleStarted: true, telephone: "booked" as const },
      "View",
    ],
  ])("%s", (_name, over, label) => {
    expect(inRoomBarLabel(action(over))).toBe(label);
  });

  it("has no button when there is nothing to do", () => {
    expect(inRoomBarLabel(action({ registration: "pending" }))).toBeNull();
    expect(inRoomBarLabel(action({ saleStarted: true }))).toBeNull();
  });
});

describe("the in-room controls", () => {
  it("changes a standing absentee bid rather than leaving another", () => {
    const set = action({ absenteeMax: "3000.00" });
    const none = action();
    if (!set.primary || !none.primary) throw new Error("expected a main control");
    expect(inRoomControlLabel(set.primary, inRoomStandingOf(set))).toBe("Change absentee bid");
    expect(inRoomControlLabel(none.primary, inRoomStandingOf(none))).toBe("Leave an absentee bid");
  });

  it("knows when the bidder holds a telephone line", () => {
    expect(inRoomStandingOf(action({ telephone: "requested" })).telephoneLine).toBe(true);
    expect(inRoomStandingOf(action()).telephoneLine).toBe(false);
  });

  it("asks to ring client services only once the sale has started", () => {
    expect(inRoomAsksToCall(action({ saleStarted: true }))).toBe(true);
    expect(inRoomAsksToCall(action())).toBe(false);
  });

  it("draws each line with a shape as well as a tone", () => {
    const [line] = action({ absenteeMax: "3000.00" }).lines;
    if (!line) throw new Error("expected a line");
    expect(inRoomStateLine(line)).toEqual({
      text: "Absentee bid set: up to £3000.00",
      tone: "success",
      icon: "tick",
    });
  });

  it("surfaces an in-room lot on the in-room entry, never the bid entry", () => {
    expect(LOT_ACTION_SURFACE.in_room).toBe("in_room_entry");
  });
});
