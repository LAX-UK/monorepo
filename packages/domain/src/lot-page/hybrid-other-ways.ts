import {
  IN_ROOM_COPY,
  type InRoomBidderLine,
  type InRoomControl,
  type InRoomTelephoneState,
} from "./in-room-action.js";
import type { LotLifecycleKind } from "./lifecycle-copy.js";
import type { LotRegistrationState } from "./viewer-state.js";

/**
 * What a bidder can do on a lot of a hybrid sale besides the online bid, which stays the main
 * action. The online maximum already places an absentee-style bid, so it is not offered twice:
 * the only other way in is a telephone line.
 */
export type HybridOtherWays = {
  /** The request, offered until the sale starts; `null` once it has or when a line is held. */
  telephone: InRoomControl | null;
  /** The sentence that sends the bidder to the phone once lines can no longer be booked. */
  help: string | null;
  /** The telephone line the viewer has asked for, or staff have confirmed. */
  lines: readonly InRoomBidderLine[];
};

export type HybridOtherWaysInput = {
  lifecycle: LotLifecycleKind;
  /** The sale's start has passed, even if the auctioneer has not begun. */
  saleStarted: boolean;
  signedIn: boolean;
  registrationRequired: boolean;
  registration: LotRegistrationState;
  identityVerified: boolean;
  telephone: InRoomTelephoneState;
};

/**
 * The lifecycles of a hybrid lot in which the room is the way to bid, once the sale has started.
 * Not while the lot is closing: there is no time left to call in.
 */
const ROOM_RUNNING: ReadonlySet<LotLifecycleKind> = new Set([
  "live",
  "extended",
  "liveSaleroom",
  "saleroomPaused",
]);

const TELEPHONE: InRoomControl = { intent: "telephone", label: IN_ROOM_COPY.telephone };

const TELEPHONE_LINE: Readonly<Record<InRoomTelephoneState, InRoomBidderLine | null>> = {
  none: null,
  requested: {
    kind: "telephone_requested",
    text: IN_ROOM_COPY.telephoneRequested,
    tone: "info",
  },
  booked: { kind: "telephone_booked", text: IN_ROOM_COPY.telephoneBooked, tone: "success" },
};

/** Whether the person has finished the steps the online bid asks before anything else. */
function mayTakePart(input: HybridOtherWaysInput): boolean {
  if (!input.signedIn || !input.identityVerified) return false;
  return !input.registrationRequired || input.registration === "approved";
}

/**
 * The "Other ways to bid" group of a hybrid lot. Signing in, registering and verifying belong to
 * the online bid, so until they are done the group is left out. Pure.
 */
export function resolveHybridOtherWays(input: HybridOtherWaysInput): HybridOtherWays | null {
  const scheduled = input.lifecycle === "scheduled";
  if (!(scheduled || ROOM_RUNNING.has(input.lifecycle)) || !mayTakePart(input)) return null;
  const beforeStart = scheduled && !input.saleStarted;
  const line = TELEPHONE_LINE[input.telephone];
  const lines = line ? [line] : [];
  if (beforeStart) {
    return { telephone: line ? null : TELEPHONE, help: null, lines };
  }
  return { telephone: null, help: IN_ROOM_COPY.callToBid, lines };
}
