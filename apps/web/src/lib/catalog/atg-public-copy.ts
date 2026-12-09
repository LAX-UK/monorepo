import type { AtgLotResult } from "@/lib/catalog/atg-lot-result";
import { formatAtgDay, formatAtgMoment } from "@/lib/catalog/atg-moment";

import type { AtgSalePhase } from "@auction/domain";

export type { AtgSalePhase };

/**
 * A sale's state pill once its lots are open for bidding or closing: neutral, with the live dot
 * while lots are open or closing. Before the opening the sale's own "Opens {day}" badge reads right.
 */
export type AtgSalePill = { label: string; dot: boolean };

/** The one name visitors know the ATG-run saleroom by. Every public string says this, never "ATG". */
export const LAX_AUCTIONS = "LAX Auctions";

/** The main button of a live sale or lot run on LAX Auctions. */
export const ATG_BID_LABEL = `Bid on ${LAX_AUCTIONS}`;

export const ATG_SALE_PILL: Readonly<Record<"live" | "closing" | "finished", AtgSalePill>> = {
  live: { label: `Live on ${LAX_AUCTIONS}`, dot: true },
  closing: { label: "Closing now", dot: true },
  finished: { label: "Bidding closed", dot: false },
};

/** Card line for an ATG-run lot: the label, and the value that says where it stands. */
export type AtgLineCopy = { label: string; value: string };

/**
 * What a card says in place of a price. A LAX price is never shown for an ATG-run lot. `opensOn`
 * is the day bidding opens, given while the lot has not opened yet: it never reads as bidding.
 */
export function atgLineCopy(
  result: AtgLotResult,
  hammerText: string | null,
  opensOn: string | null = null,
): AtgLineCopy {
  switch (result.kind) {
    case "open":
      return opensOn
        ? { label: `On ${LAX_AUCTIONS}`, value: `Opens ${opensOn}` }
        : { label: "Bidding", value: `On ${LAX_AUCTIONS}` };
    case "closed":
      return { label: "Bidding", value: "Closed" };
    case "sold":
      return hammerText
        ? { label: "Sold", value: `${hammerText} hammer` }
        : { label: "Result", value: "Sold" };
    case "not_sold":
      return { label: "Result", value: "Not sold" };
  }
}

/** The lot page's figures while the lot is open, from the LAX catalogue (never a bid). */
export const ATG_STARTING_BID_LABEL = "Starting bid";
export const ATG_ESTIMATE_LABEL = "Estimate";

/** Pill text for an ATG-run lot that has closed without a result yet. */
export const ATG_LOT_CLOSED_LABEL = "Closed";

export type AtgSaleTimes = { startTime: Date; endTime: Date };

/** The sale facts the panel copy reads: its times, and how many lots sold once it has ended. */
export type AtgSaleFacts = AtgSaleTimes & { atgLotCount?: number; atgSoldLotCount?: number };

export type AtgPanelCopy = {
  label: string;
  /** A headline under the label, for the phases that have something to give. */
  title: string | null;
  /** One line of fact under the title, such as how many lots sold. */
  detail: string | null;
  text: string;
  /** The link's words; null when there is nothing more to do on LAX Auctions. */
  button: string | null;
  /** Accessible name of the panel. */
  ariaLabel: string;
  /** Finished phases offer the link as a secondary action. */
  emphasis: "primary" | "secondary";
  /** A lot that did not sell offers a private enquiry first; the link above stays as a second way. */
  enquiryButton?: string;
};

/** The secondary link under the main button: the same sale on the other site that lists it. */
/**
 * The sale format help text for a sale run on the partner platform. It names none of LAX's own
 * bidding rules and makes no promise about the partner's approval, payment or collection.
 */
export const ATG_FORMAT_HELP = {
  tagline: `Bidding is on ${LAX_AUCTIONS}`,
  description: `This sale is run on ${LAX_AUCTIONS}, our partner auction platform. Bidding and closing times are on its site. This page shows the catalogue, starting bids and estimates, and results after the sale.`,
  steps: [
    {
      title: "Register and bid",
      description: `Register for this sale on ${LAX_AUCTIONS} and place your bids there.`,
    },
    {
      title: "Closing times",
      description: `Each lot closes at the time shown on ${LAX_AUCTIONS}.`,
    },
  ],
} as const;

export const ATG_SALEROOM_LINK_LABEL = "Also on the-saleroom";
export const ATG_ENQUIRY_BUTTON = "Make an enquiry";

/** What the lot panel's words depend on: its result, the hammer as printed, its own close. */
export type AtgLotCopyInput = {
  result: AtgLotResult;
  hammerText: string | null;
  endTime?: Date | undefined;
};

const SIGN_IN_LINE = "Sign in with your LAX account.";
const BIDDING_ARIA = `Bidding on ${LAX_AUCTIONS}`;
const RESULTS_ARIA = `${LAX_AUCTIONS} results`;

function soldLotsLine(sale: AtgSaleFacts): string | null {
  const { atgSoldLotCount: sold, atgLotCount: total } = sale;
  if (sold === undefined || total === undefined || total === 0) return null;
  return `${sold} of ${total} ${total === 1 ? "lot" : "lots"} sold`;
}

function salePanelCopy(phase: AtgSalePhase, sale: AtgSaleFacts, now: Date): AtgPanelCopy {
  switch (phase) {
    case "before":
      return {
        label: `On ${LAX_AUCTIONS}`,
        title: `Bidding opens ${formatAtgMoment(sale.startTime, now)}`,
        detail: null,
        text: `This sale runs on ${LAX_AUCTIONS}, our online saleroom. Sign in with your LAX account and register to bid before it opens.`,
        button: `Register on ${LAX_AUCTIONS}`,
        ariaLabel: BIDDING_ARIA,
        emphasis: "primary",
      };
    case "live":
      return {
        label: `Live on ${LAX_AUCTIONS}`,
        title: `Lots close one by one from ${formatAtgMoment(sale.endTime, now)}`,
        detail: null,
        text: `Bids, closing times and results are on ${LAX_AUCTIONS}. ${SIGN_IN_LINE} No new account needed.`,
        button: ATG_BID_LABEL,
        ariaLabel: BIDDING_ARIA,
        emphasis: "primary",
      };
    case "closing":
      return {
        label: "Closing now",
        title: "Lots are closing one by one",
        detail: null,
        text: `A late bid can extend a lot by a few minutes. Follow the closing live on ${LAX_AUCTIONS}.`,
        button: `Watch the closing on ${LAX_AUCTIONS}`,
        ariaLabel: BIDDING_ARIA,
        emphasis: "primary",
      };
    case "finished":
      return {
        label: "Bidding has closed",
        title: "Results to follow",
        detail: null,
        text: `Results appear here shortly. You can see them now on ${LAX_AUCTIONS}.`,
        button: `See results on ${LAX_AUCTIONS}`,
        ariaLabel: RESULTS_ARIA,
        emphasis: "secondary",
      };
    case "ended":
      return {
        label: "Sale ended",
        title: formatAtgDay(sale.endTime, now),
        detail: soldLotsLine(sale),
        text: "Hammer prices are shown on each lot.",
        button: `See results on ${LAX_AUCTIONS}`,
        ariaLabel: RESULTS_ARIA,
        emphasis: "secondary",
      };
  }
}

/** The lot's own words once ATG has ended it; null while it is still open. */
function lotResultCopy(
  result: AtgLotResult,
  closedAt: Date,
  hammerText: string | null,
  now: Date,
  phase: AtgSalePhase | null,
): AtgPanelCopy | null {
  const seeResult = {
    button: `See the result on ${LAX_AUCTIONS}`,
    ariaLabel: RESULTS_ARIA,
    emphasis: "secondary" as const,
  };
  switch (result.kind) {
    case "open":
      return null;
    case "closed":
      return {
        label: ATG_LOT_CLOSED_LABEL,
        title: "Bidding has closed",
        detail: null,
        // Results are on their way only while the auction is still open at staff's end; once it
        // is closed, a lot with no result simply has none to show here.
        text:
          phase === "ended"
            ? `The result is on ${LAX_AUCTIONS}.`
            : "The result will appear here shortly.",
        ...seeResult,
      };
    case "sold":
      return {
        label: "Sold",
        title: hammerText ? `Hammer price ${hammerText}` : null,
        detail: null,
        text: hammerText
          ? `Sold on ${LAX_AUCTIONS} on ${formatAtgDay(closedAt, now)}. Buyer's premium and charges were added to this price.`
          : `This lot sold on ${LAX_AUCTIONS}.`,
        button: null,
        ariaLabel: RESULTS_ARIA,
        emphasis: "secondary",
      };
    case "not_sold":
      return {
        label: "Not sold",
        title: null,
        detail: null,
        text: "This lot didn't sell. You can ask us about buying it privately.",
        enquiryButton: ATG_ENQUIRY_BUTTON,
        ...seeResult,
      };
  }
}

/**
 * A lot's words when its sale did not load, so its phase is not known: where it is bid on, or its
 * result when the lot itself carries one. The page never shows LAX bidding for an ATG lot.
 */
export function atgNeutralLotCopy(lot: AtgLotCopyInput, now: Date): AtgPanelCopy {
  const done = lotResultCopy(lot.result, lot.endTime ?? now, lot.hammerText, now, null);
  if (done) return done;
  return {
    label: `On ${LAX_AUCTIONS}`,
    title: `Bidding on ${LAX_AUCTIONS}`,
    detail: null,
    text: `Bids, closing times and results for this lot are on ${LAX_AUCTIONS}. ${SIGN_IN_LINE} No new account needed.`,
    button: `View this lot on ${LAX_AUCTIONS}`,
    ariaLabel: BIDDING_ARIA,
    emphasis: "primary",
  };
}

function lotPanelCopy(
  phase: AtgSalePhase,
  sale: AtgSaleTimes,
  lot: AtgLotCopyInput,
  now: Date,
): AtgPanelCopy {
  const { result, hammerText, endTime } = lot;
  const done = lotResultCopy(result, endTime ?? sale.endTime, hammerText, now, phase);
  if (done) return done;
  if (phase === "before") {
    return {
      label: `On ${LAX_AUCTIONS}`,
      title: null,
      detail: null,
      text: `Bidding opens ${formatAtgMoment(sale.startTime, now)} on ${LAX_AUCTIONS}. Sign in with your LAX account and register to bid.`,
      button: `Register on ${LAX_AUCTIONS}`,
      ariaLabel: BIDDING_ARIA,
      emphasis: "primary",
    };
  }
  if (phase === "closing") {
    return {
      label: "Closing now",
      title: null,
      detail: null,
      text: `This lot is closing now. A late bid can extend it by a few minutes. The current bid and exact closing time are on ${LAX_AUCTIONS}.`,
      button: `Watch the closing on ${LAX_AUCTIONS}`,
      ariaLabel: BIDDING_ARIA,
      emphasis: "primary",
    };
  }
  return {
    label: `Live on ${LAX_AUCTIONS}`,
    title: null,
    detail: null,
    text: `Lots close from ${formatAtgMoment(sale.endTime, now)}. The current bid and exact closing time are on ${LAX_AUCTIONS}.`,
    button: ATG_BID_LABEL,
    ariaLabel: BIDDING_ARIA,
    emphasis: "primary",
  };
}

/** All public copy of the ATG-run sale and lot panels, by phase. `lot` switches to lot wording. */
export function atgPanelCopy(
  phase: AtgSalePhase,
  sale: AtgSaleFacts,
  now: Date,
  lot?: AtgLotCopyInput,
): AtgPanelCopy {
  return lot ? lotPanelCopy(phase, sale, lot, now) : salePanelCopy(phase, sale, now);
}

/** Lot pill text while the sale has not ended: when bidding opens, that it is live or closing. */
export function atgLotBadgeLabel(
  phase: Exclude<AtgSalePhase, "ended">,
  startTime: Date,
  now: Date,
): string {
  if (phase === "before") return `Opens ${formatAtgDay(startTime, now)}`;
  if (phase === "closing") return "Closing now";
  if (phase === "finished") return ATG_LOT_CLOSED_LABEL;
  return `Live on ${LAX_AUCTIONS}`;
}
