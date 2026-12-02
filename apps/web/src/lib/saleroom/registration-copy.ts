import type { SaleDeliveryMode } from "@auction/types";
import { saleRegistersEveryBidder } from "@auction/validators";

/**
 * The words of the sale page's registration block. The registration steps are the same for every
 * sale; an in-room sale words the form and the paddle for the room, and never mentions bidding
 * online.
 */
export type RegistrationCopy = {
  formTitle: string;
  formIntro: string;
  /** The line for an approved registration that has been given a paddle. */
  paddleLine: (paddle: number) => string;
};

const WEB_COPY: RegistrationCopy = {
  formTitle: "Register to bid (buyer agents)",
  formIntro:
    "For organisations bidding as agents on this sale. Private collectors can bid online after sign-in and identity verification — no separate registration.",
  paddleLine: (paddle) => `Your in-room paddle: ${paddle}`,
};

const ROOM_COPY: RegistrationCopy = {
  formTitle: "Register to bid",
  formIntro:
    "Register before the sale so your identity and paddle are ready. You will need a paddle to bid in the room, or by telephone or absentee bid.",
  paddleLine: (paddle) =>
    `Your paddle: ${paddle}. Use it in the room, or for telephone and absentee bids.`,
};

export function registrationCopyFor(deliveryMode?: SaleDeliveryMode): RegistrationCopy {
  return deliveryMode !== undefined && saleRegistersEveryBidder(deliveryMode)
    ? ROOM_COPY
    : WEB_COPY;
}
