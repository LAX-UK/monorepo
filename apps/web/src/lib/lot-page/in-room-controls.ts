import {
  IN_ROOM_COPY,
  type InRoomAction,
  type InRoomBidderLine,
  type InRoomControl,
  type LotStatusTone,
  type StateLine,
  type StateLineIcon,
} from "@auction/domain";

/** Where the in-room steps that are links, not dialogs, take the person. */
export type InRoomLinkHrefs = {
  sign_in: string;
  register: string;
  verify: string;
};

/** The wording the in-room action uses once the viewer has something standing. */
export const IN_ROOM_CHANGE_ABSENTEE = "Change absentee bid";
export const IN_ROOM_VIEW_BOOKING = "View booking";

/** The phone bar's button: one short word per state, so it fits beside the figure. */
export const IN_ROOM_BAR_LABEL = {
  absentee: "Absentee bid",
  absenteeSet: "Change",
  telephoneLine: "View",
  register: "Register",
  verify: "Verify",
  sign_in: "Sign in",
} as const;

export type InRoomStanding = {
  absenteeSet: boolean;
  /** The viewer has asked for a telephone line, or staff have confirmed one. */
  telephoneLine: boolean;
};

export function inRoomStandingOf(action: InRoomAction): InRoomStanding {
  return {
    absenteeSet: action.lines.some((line) => line.kind === "absentee_set"),
    telephoneLine: action.lines.some(
      (line) => line.kind === "telephone_requested" || line.kind === "telephone_booked",
    ),
  };
}

/** What the main button says: a bidder with a standing absentee bid changes it. */
export function inRoomControlLabel(control: InRoomControl, standing: InRoomStanding): string {
  if (control.intent === "absentee" && standing.absenteeSet) return IN_ROOM_CHANGE_ABSENTEE;
  return control.label;
}

/**
 * The label on the phone bar's button, or `null` when the bar has no button. A viewer whose only
 * step is a telephone line they already hold is offered it to view.
 */
export function inRoomBarLabel(action: InRoomAction): string | null {
  const standing = inRoomStandingOf(action);
  const intent = action.primary?.intent;
  switch (intent) {
    case "absentee":
      return standing.absenteeSet ? IN_ROOM_BAR_LABEL.absenteeSet : IN_ROOM_BAR_LABEL.absentee;
    case "sign_in":
    case "register":
    case "verify":
      return IN_ROOM_BAR_LABEL[intent];
    case "telephone":
      return IN_ROOM_BAR_LABEL.telephoneLine;
    case undefined:
      return standing.telephoneLine ? IN_ROOM_BAR_LABEL.telephoneLine : null;
  }
}

/** The room's standing lines are drawn with the state line the rest of the page uses. */
const ICON_BY_TONE: Readonly<Record<LotStatusTone, StateLineIcon>> = {
  success: "tick",
  warning: "alert",
  danger: "alert",
  info: "dot",
  neutral: "dot",
};

export function inRoomStateLine(line: InRoomBidderLine): StateLine {
  return { text: line.text, tone: line.tone, icon: ICON_BY_TONE[line.tone] };
}

/** The sentence of the in-room action that asks the bidder to ring client services. */
export function inRoomAsksToCall(action: InRoomAction): boolean {
  return action.help === IN_ROOM_COPY.callToBid;
}
