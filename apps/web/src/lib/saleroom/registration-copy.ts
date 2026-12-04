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
  /** The words around the paddle number, so the number itself can be set apart on screen. */
  paddleParts: { before: string; after: string };
  /** The line for an approved registration that has been given a paddle. */
  paddleLine: (paddle: number) => string;
};

type CopyWords = Omit<RegistrationCopy, "paddleLine">;

function withPaddleLine(words: CopyWords): RegistrationCopy {
  const { before, after } = words.paddleParts;
  return { ...words, paddleLine: (paddle) => `${before}${paddle}${after}` };
}

const WEB_COPY = withPaddleLine({
  formTitle: "Register to bid (buyer agents)",
  formIntro:
    "For organisations bidding as agents on this sale. Private collectors can bid online after sign-in and identity verification — no separate registration.",
  paddleParts: { before: "Your paddle for this sale: ", after: "" },
});

const ROOM_COPY = withPaddleLine({
  formTitle: "Register to bid",
  formIntro:
    "Register before the sale so your identity and paddle are ready. You will need a paddle to bid in the room, or by telephone or absentee bid.",
  paddleParts: {
    before: "Your paddle: ",
    after: ". Use it in the room, or for telephone and absentee bids.",
  },
});

export function registrationCopyFor(deliveryMode?: SaleDeliveryMode): RegistrationCopy {
  return deliveryMode !== undefined && saleRegistersEveryBidder(deliveryMode)
    ? ROOM_COPY
    : WEB_COPY;
}
