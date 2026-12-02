import type { LotLifecycleKind, LotStatusTone } from "./lifecycle-copy.js";
import type { LotRegistrationState } from "./viewer-state.js";

/**
 * What a bidder can do on a lot in an in-room-only sale. There is no online bid: the steps are a
 * standing absentee bid, a telephone line, or the sign-in, registration and identity steps that
 * come before them.
 */
export type InRoomIntent = "absentee" | "telephone" | "sign_in" | "register" | "verify";

export type InRoomControl = { intent: InRoomIntent; label: string };

/** Where the viewer stands on the sale, as a line under the buttons. */
export type InRoomBidderLineKind =
  | "register"
  | "registration_pending"
  | "verify"
  | "absentee_set"
  | "telephone_requested"
  | "telephone_booked";

export type InRoomBidderLine = {
  kind: InRoomBidderLineKind;
  text: string;
  tone: LotStatusTone;
};

/** The action area of an in-room lot, as data for the page to draw. */
export type InRoomAction = {
  primary: InRoomControl | null;
  secondary: InRoomControl | null;
  /** A plain sentence under the buttons; `null` when there is nothing to add. */
  help: string | null;
  /** Everything the viewer has already done or still has to do, in the order it should read. */
  lines: readonly InRoomBidderLine[];
};

export type InRoomTelephoneState = "none" | "requested" | "booked";

export type InRoomActionInput = {
  lifecycle: LotLifecycleKind;
  /** The sale's start has passed: absentee bids are closed even if the auctioneer has not begun. */
  saleStarted?: boolean;
  signedIn: boolean;
  registrationRequired: boolean;
  registration: LotRegistrationState;
  /** The viewer has verified their identity; only asked once they are registered. */
  identityVerified: boolean;
  /** The ceiling of the viewer's absentee bid on this lot; `null` when they have none. */
  absenteeMax: string | null;
  telephone: InRoomTelephoneState;
  format: { money(amount: string): string };
};

export const IN_ROOM_COPY = {
  absentee: "Leave an absentee bid",
  telephone: "Book a telephone line",
  signIn: "Sign in to take part",
  register: "Register for this sale",
  verify: "Verify your identity to bid",
  registrationPending: "Registration pending",
  telephoneRequested: "Telephone line requested",
  telephoneBooked: "Telephone line booked",
  /** The heading of the group under a hybrid lot's online bid. */
  otherWays: "Other ways to bid",
  absenteeDialogNote: "We bid for you in the room, up to your maximum, until the sale starts.",
  noOnlineBidding: "There is no online bidding in this sale.",
  /** Telephone lines are booked ahead of the sale; once it has started the bidder rings us. */
  callToBid: "Call client services to bid by telephone.",
} as const;

const SIGN_IN: InRoomControl = { intent: "sign_in", label: IN_ROOM_COPY.signIn };
const ABSENTEE: InRoomControl = { intent: "absentee", label: IN_ROOM_COPY.absentee };
const TELEPHONE: InRoomControl = { intent: "telephone", label: IN_ROOM_COPY.telephone };

/** The step a registered, verified bidder has yet to take before the sale lets them in, if any. */
function gate(input: InRoomActionInput): {
  control: InRoomControl | null;
  line: InRoomBidderLine | null;
  closed?: true;
} {
  if (input.registrationRequired) {
    if (input.registration === "pending") {
      return {
        control: null,
        line: {
          kind: "registration_pending",
          text: IN_ROOM_COPY.registrationPending,
          tone: "neutral",
        },
      };
    }
    // A declined registration has its own path (client services); the sale's steps stay closed.
    if (input.registration === "declined") return { control: null, line: null, closed: true };
    if (input.registration !== "approved") {
      const register = { intent: "register", label: IN_ROOM_COPY.register } as const;
      return {
        control: register,
        line: { kind: "register", text: IN_ROOM_COPY.register, tone: "neutral" },
      };
    }
  }
  if (!input.identityVerified) {
    const verify = { intent: "verify", label: IN_ROOM_COPY.verify } as const;
    return {
      control: verify,
      line: { kind: "verify", text: IN_ROOM_COPY.verify, tone: "warning" },
    };
  }
  return { control: null, line: null };
}

function standingLines(input: InRoomActionInput): InRoomBidderLine[] {
  const lines: InRoomBidderLine[] = [];
  if (input.absenteeMax !== null) {
    lines.push({
      kind: "absentee_set",
      text: `Absentee bid set: up to ${input.format.money(input.absenteeMax)}`,
      tone: "success",
    });
  }
  if (input.telephone === "requested") {
    lines.push({
      kind: "telephone_requested",
      text: IN_ROOM_COPY.telephoneRequested,
      tone: "info",
    });
  }
  if (input.telephone === "booked") {
    lines.push({ kind: "telephone_booked", text: IN_ROOM_COPY.telephoneBooked, tone: "success" });
  }
  return lines;
}

type Shape = Pick<InRoomAction, "primary" | "secondary" | "help">;

/** Before the sale: absentee first, telephone second. */
function beforeSale(): Shape {
  return { primary: ABSENTEE, secondary: TELEPHONE, help: IN_ROOM_COPY.noOnlineBidding };
}

/** The sale has started: absentee bids and telephone bookings are closed, so the bidder rings us. */
function roomRunning(): Shape {
  return { primary: null, secondary: null, help: IN_ROOM_COPY.callToBid };
}

/** On the block there is nothing left to do but watch. */
function onTheBlock(): Shape {
  return { primary: null, secondary: null, help: null };
}

/** One row per in-room lifecycle, so a new one is a new row rather than another branch. */
const SHAPE_BY_LIFECYCLE: Readonly<Partial<Record<LotLifecycleKind, () => Shape>>> = {
  inRoomUpcoming: beforeSale,
  inRoomLive: roomRunning,
  inRoomOnBlock: onTheBlock,
};

/**
 * The action area for a lot in an in-room-only sale. Signing in and the registration and
 * identity steps come before the sale's own buttons; a lot on the block offers nothing. Pure.
 */
export function resolveInRoomAction(input: InRoomActionInput): InRoomAction {
  const shape =
    input.lifecycle === "inRoomUpcoming" && input.saleStarted
      ? roomRunning
      : SHAPE_BY_LIFECYCLE[input.lifecycle];
  if (!shape) return { primary: null, secondary: null, help: null, lines: [] };
  const base = shape();
  if (base.primary === null && base.secondary === null) {
    return { ...base, lines: input.signedIn ? standingLines(input) : [] };
  }
  if (!input.signedIn) return { ...base, primary: SIGN_IN, secondary: null, lines: [] };
  const { control, line, closed } = gate(input);
  const lines = [...(line ? [line] : []), ...standingLines(input)];
  if (closed) return { ...base, primary: null, secondary: null, lines };
  if (line) return { ...base, primary: control, secondary: null, lines };
  return { ...base, lines };
}
