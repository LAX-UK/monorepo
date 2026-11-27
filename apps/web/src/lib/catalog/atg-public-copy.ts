import { formatAtgDay, formatAtgMoment } from "@/lib/catalog/atg-moment";

/** Where an ATG-run sale stands for a visitor: not open yet, taking bids, or finished. */
export type AtgSalePhase = "before" | "live" | "ended";

/** The one name visitors know the ATG-run saleroom by. Every public string says this, never "ATG". */
export const LAX_AUCTIONS = "LAX Auctions";

/** Pill text for an ATG-run lot that is on LAX Auctions (before or while bidding). */
export const ATG_CARD_LINE_VALUE = `On ${LAX_AUCTIONS}`;

/** Pill text for an ATG-run lot that has closed without a result yet. */
export const ATG_LOT_CLOSED_LABEL = "Closed";

export type AtgSaleTimes = { startTime: Date; endTime: Date };

export type AtgPanelCopy = {
  label: string;
  /** A headline under the label, for the phases that have a date to give. */
  title: string | null;
  text: string;
  button: string;
  /** Accessible name of the panel. */
  ariaLabel: string;
  /** Finished phases offer the link as a secondary action. */
  emphasis: "primary" | "secondary";
};

const SIGN_IN_LINE = "Sign in with your LAX account.";

function lotResultText(sold: boolean | undefined): string {
  if (sold === true) return `This lot sold on ${LAX_AUCTIONS}.`;
  if (sold === false) return `This lot did not sell on ${LAX_AUCTIONS}.`;
  return "Bidding on this lot has closed.";
}

function salePanelCopy(phase: AtgSalePhase, times: AtgSaleTimes, now: Date): AtgPanelCopy {
  if (phase === "before") {
    return {
      label: `On ${LAX_AUCTIONS}`,
      title: `Bidding opens ${formatAtgMoment(times.startTime, now)}`,
      text: `This sale runs on ${LAX_AUCTIONS}, our online saleroom. Sign in with your LAX account and register to bid before it opens.`,
      button: `Register on ${LAX_AUCTIONS}`,
      ariaLabel: `Bidding on ${LAX_AUCTIONS}`,
      emphasis: "primary",
    };
  }
  if (phase === "live") {
    return {
      label: `Live on ${LAX_AUCTIONS}`,
      title: `Lots close one by one from ${formatAtgMoment(times.endTime, now)}`,
      text: `Bids, closing times and results are on ${LAX_AUCTIONS}. ${SIGN_IN_LINE} No new account needed.`,
      button: `Bid on ${LAX_AUCTIONS}`,
      ariaLabel: `Bidding on ${LAX_AUCTIONS}`,
      emphasis: "primary",
    };
  }
  return {
    label: `Ended on ${LAX_AUCTIONS}`,
    title: null,
    text: `Bidding on this sale has closed on ${LAX_AUCTIONS}.`,
    button: `See results on ${LAX_AUCTIONS}`,
    ariaLabel: `${LAX_AUCTIONS} results`,
    emphasis: "secondary",
  };
}

function lotPanelCopy(
  phase: AtgSalePhase,
  times: AtgSaleTimes,
  sold: boolean | undefined,
  now: Date,
): AtgPanelCopy {
  if (phase === "before") {
    return {
      label: `On ${LAX_AUCTIONS}`,
      title: null,
      text: `Bidding opens ${formatAtgMoment(times.startTime, now)} on ${LAX_AUCTIONS}. Sign in with your LAX account and register to bid.`,
      button: `Register on ${LAX_AUCTIONS}`,
      ariaLabel: `Bidding on ${LAX_AUCTIONS}`,
      emphasis: "primary",
    };
  }
  if (phase === "live") {
    return {
      label: `Live on ${LAX_AUCTIONS}`,
      title: null,
      text: `Closes from ${formatAtgMoment(times.endTime, now)}. The current bid and exact closing time are on ${LAX_AUCTIONS}.`,
      button: `Bid on ${LAX_AUCTIONS}`,
      ariaLabel: `Bidding on ${LAX_AUCTIONS}`,
      emphasis: "primary",
    };
  }
  return {
    label: `Ended on ${LAX_AUCTIONS}`,
    title: null,
    text: lotResultText(sold),
    button: `See the result on ${LAX_AUCTIONS}`,
    ariaLabel: `${LAX_AUCTIONS} results`,
    emphasis: "secondary",
  };
}

/** All public copy of the ATG-run sale and lot panels, by phase. `lot` switches to lot wording. */
export function atgPanelCopy(
  phase: AtgSalePhase,
  times: AtgSaleTimes,
  now: Date,
  lot?: { sold: boolean | undefined },
): AtgPanelCopy {
  return lot ? lotPanelCopy(phase, times, lot.sold, now) : salePanelCopy(phase, times, now);
}

/** Lot pill text while the sale has not ended: when bidding opens, or that it is live. */
export function atgLotBadgeLabel(phase: "before" | "live", startTime: Date, now: Date): string {
  return phase === "before" ? `Opens ${formatAtgDay(startTime, now)}` : `Live on ${LAX_AUCTIONS}`;
}
