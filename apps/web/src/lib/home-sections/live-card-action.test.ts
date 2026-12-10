import { describe, expect, it } from "vitest";
import {
  type LiveCardAction,
  type LiveCardBidding,
  type LiveCardViewer,
  liveCardAction,
  liveCardReadsViewer,
} from "./live-card-action";

const web: LiveCardBidding = { kind: "web", registerHref: "/sales/s#register-to-bid" };
const atg: LiveCardBidding = {
  kind: "atg",
  href: "https://auctions.example/s",
  label: "Bid on ATG",
};
const room: LiveCardBidding = { kind: "in-room" };

const register: LiveCardAction = {
  kind: "link",
  label: "Register to bid",
  href: "/sales/s#register-to-bid",
};
const bidOnAtg: LiveCardAction = {
  kind: "link",
  label: "Bid on ATG",
  href: "https://auctions.example/s",
  external: true,
};

describe("liveCardAction", () => {
  it.each<[string, LiveCardBidding, LiveCardViewer, LiveCardAction | null]>([
    ["web, visitor", web, "anonymous", register],
    ["web, pending", web, "pending", { kind: "status", label: "Registration pending" }],
    ["web, approved", web, "approved", { kind: "status", label: "You’re registered" }],
    ["web, declined", web, "declined", null],
    ["web, staff", web, "staff", null],
    ["atg, visitor", atg, "anonymous", bidOnAtg],
    ["atg, approved", atg, "approved", bidOnAtg],
    ["atg, staff", atg, "staff", null],
    ["in the room, visitor", room, "anonymous", null],
    ["in the room, approved", room, "approved", null],
    ["in the room, staff", room, "staff", null],
  ])("%s", (_name, bidding, viewer, expected) => {
    expect(liveCardAction(bidding, viewer)).toEqual(expected);
  });
});

describe("liveCardReadsViewer", () => {
  it("reads the registration only for a signed-in buyer on a web sale", () => {
    expect(liveCardReadsViewer(web, true)).toBe(true);
    expect(liveCardReadsViewer(web, false)).toBe(false);
    expect(liveCardReadsViewer(atg, true)).toBe(false);
    expect(liveCardReadsViewer(room, true)).toBe(false);
  });
});
