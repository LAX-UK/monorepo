import type { AtgLotResult } from "@/lib/catalog/atg-lot-result";
import { formatAtgDay, formatAtgMoment } from "@/lib/catalog/atg-moment";

import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { AtgSalePhase } from "@auction/domain";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";

export type { AtgSalePhase };

/**
 * A sale's state pill once its lots are open for bidding or closing: neutral, with the live dot
 * while lots are open or closing. Before the opening the sale's own "Opens {day}" badge reads right.
 */
export type AtgSalePill = { label: string; dot: boolean };

/**
 * The partner platform's words. Every public string below is one of its short forms or is built
 * from its name, so renaming the platform is one edit in `@auction/domain`.
 */
const PARTNER = SALE_PLATFORM_WORDS.atg;

/** The main button of a live sale or lot run on the partner platform. */
export const ATG_BID_LABEL = PARTNER.bid;

/** Where an ATG-run lot is bid on, as a label: "On ATG". */
export const ATG_ON_LABEL = PARTNER.on;

/** The link to the partner while lots are closing. */
export const ATG_WATCH_CLOSING_LABEL = `Watch the closing on ${PARTNER.name}`;

export const ATG_SALE_PILL: Readonly<Record<"live" | "closing" | "finished", AtgSalePill>> = {
  live: { label: PARTNER.live, dot: true },
  closing: { label: "Closing now", dot: true },
  finished: { label: "Bidding closed", dot: false },
};

/**
 * The "Bidding on …" chip of a sale run on the partner platform, or null while the state pill
 * already names it ("Live on ATG"): the platform is said once, never in the pill and the chip.
 */
export function atgPhaseMarker(phase: AtgSalePhase | null): string | null {
  return phase === null || phase === "live" ? null : PARTNER.marker;
}

/** Card line for an ATG-run lot: the label, and the value that says where it stands. */
export type AtgLineCopy = {
  label: string;
  value: string;
  /** The value names the partner's site, so the card marks it with the outbound arrow. */
  outbound?: true;
};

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
        ? { label: PARTNER.on, value: `Opens ${opensOn}` }
        : { label: "Bidding", value: PARTNER.on, outbound: true };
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
  /** Under the main button: the site it goes to and how to sign in. Null when no button leaves. */
  note: string | null;
  /** Whether the "How bidding on ATG works" link is offered: only while bidding is still to come or on. */
  explainer: boolean;
  /** The link's words; null when there is nothing more to do on the partner's site. */
  button: string | null;
  /** Accessible name of the panel. */
  ariaLabel: string;
  /** Finished phases offer the link as a secondary action. */
  emphasis: "primary" | "secondary";
  /** A lot that did not sell offers a private enquiry first; the link above stays as a second way. */
  enquiryButton?: string;
};

/** The label of the explainer link under the panel: "How bidding on ATG works". */
export const ATG_HOW_IT_WORKS_LABEL = `How bidding on ${PARTNER.name} works`;

/**
 * The sale format help text for a sale run on the partner platform. It names none of LAX's own
 * bidding rules and makes no promise about the partner's approval, payment or collection.
 */
export const ATG_FORMAT_HELP = {
  tagline: `Listed here; bidding runs on ${PARTNER.firstMention}.`,
  description: `${PARTNER.name} is ${PARTNER.company}, the company behind the-saleroom. It runs the bidding for this sale on ${PARTNER.host}.`,
  steps: [
    {
      title: "Sign in",
      description: `at ${PARTNER.host} with your ${LAX_PRODUCT_NAMES.account}. No new account needed.`,
    },
    { title: "Register for this sale", description: "there." },
    {
      title: "Bid there.",
      description: `Current bids, closing times and extensions follow ${PARTNER.name}'s rules and are shown on its site. Results appear here after the sale.`,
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

const BIDDING_ARIA = PARTNER.marker;
const RESULTS_ARIA = `${PARTNER.name} results`;

/** Under a button that leaves for the partner's site: where it goes, then the sign-in line. */
function goingNote(signIn: string): string {
  return `${PARTNER.address} ${signIn}`;
}

const ACCOUNT = LAX_PRODUCT_NAMES.account;
const SIGN_IN_NO_NEW_ACCOUNT = `Sign in with your ${ACCOUNT}; no new account needed.`;
const SIGN_IN_LAX_ACCOUNT = `Sign in with your ${ACCOUNT}.`;

function soldLotsLine(sale: AtgSaleFacts): string | null {
  const { atgSoldLotCount: sold, atgLotCount: total } = sale;
  if (sold === undefined || total === undefined || total === 0) return null;
  return `${sold} of ${total} ${total === 1 ? "lot" : "lots"} sold`;
}

function salePanelCopy(phase: AtgSalePhase, sale: AtgSaleFacts, now: Date): AtgPanelCopy {
  switch (phase) {
    case "before":
      return {
        label: PARTNER.on,
        title: `Bidding opens ${formatAtgMoment(sale.startTime, now)}`,
        detail: null,
        text: `This sale's bidding runs on ${PARTNER.firstMention}. Sign in at ${PARTNER.host} with your ${ACCOUNT} and register before it opens.`,
        explainer: true,
        note: goingNote("No new account needed."),
        button: PARTNER.register,
        ariaLabel: BIDDING_ARIA,
        emphasis: "primary",
      };
    case "live":
      return {
        label: PARTNER.live,
        title: `Lots close one by one from ${formatAtgMoment(sale.endTime, now)}`,
        detail: null,
        text: `This sale's bidding runs on ${PARTNER.firstMention}. Bids, closing times and results are on its site.`,
        explainer: true,
        note: goingNote(SIGN_IN_NO_NEW_ACCOUNT),
        button: PARTNER.bid,
        ariaLabel: BIDDING_ARIA,
        emphasis: "primary",
      };
    case "closing":
      return {
        label: "Closing now",
        title: "Lots are closing one by one",
        detail: null,
        text: `A late bid can extend a lot by a few minutes. Follow the closing live on ${PARTNER.name}.`,
        explainer: true,
        note: goingNote(SIGN_IN_LAX_ACCOUNT),
        button: ATG_WATCH_CLOSING_LABEL,
        ariaLabel: BIDDING_ARIA,
        emphasis: "primary",
      };
    case "finished":
      return {
        label: "Bidding has closed",
        title: "Results to follow",
        detail: null,
        text: `Results appear here shortly. You can see them now on ${PARTNER.name}.`,
        explainer: false,
        note: null,
        button: `See results on ${PARTNER.name}`,
        ariaLabel: RESULTS_ARIA,
        emphasis: "secondary",
      };
    case "ended":
      return {
        label: "Sale ended",
        title: formatAtgDay(sale.endTime, now),
        detail: soldLotsLine(sale),
        text: "Hammer prices are shown on each lot.",
        explainer: false,
        note: null,
        button: `See results on ${PARTNER.name}`,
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
    explainer: false,
    note: null,
    button: `See the result on ${PARTNER.name}`,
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
            ? `The result is on ${PARTNER.name}.`
            : "The result will appear here shortly.",
        ...seeResult,
      };
    case "sold":
      return {
        label: "Sold",
        title: hammerText ? `Hammer price ${hammerText}` : null,
        detail: null,
        text: hammerText
          ? `${PARTNER.sold} on ${formatAtgDay(closedAt, now)}. Buyer's premium and charges were added to this price.`
          : `This lot sold on ${PARTNER.name}.`,
        explainer: false,
        note: null,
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
    label: PARTNER.on,
    title: PARTNER.marker,
    detail: null,
    text: `Bids, closing times and results for this lot are on ${PARTNER.firstMention}.`,
    explainer: true,
    note: goingNote(SIGN_IN_NO_NEW_ACCOUNT),
    button: `View this lot on ${PARTNER.name}`,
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
      label: PARTNER.on,
      title: null,
      detail: null,
      text: `Bidding opens ${formatAtgMoment(sale.startTime, now)} on ${PARTNER.firstMention}. Register for this sale there to bid.`,
      explainer: true,
      note: goingNote(SIGN_IN_NO_NEW_ACCOUNT),
      button: PARTNER.register,
      ariaLabel: BIDDING_ARIA,
      emphasis: "primary",
    };
  }
  if (phase === "closing") {
    return {
      label: "Closing now",
      title: null,
      detail: null,
      text: `This lot is closing now. A late bid can extend it by a few minutes. The current bid and exact closing time are on ${PARTNER.name}.`,
      explainer: true,
      note: goingNote(SIGN_IN_LAX_ACCOUNT),
      button: ATG_WATCH_CLOSING_LABEL,
      ariaLabel: BIDDING_ARIA,
      emphasis: "primary",
    };
  }
  return {
    label: PARTNER.live,
    title: null,
    detail: null,
    text: `Lots close from ${formatAtgMoment(sale.endTime, now)}. The current bid and exact closing time are on ${PARTNER.firstMention}.`,
    explainer: true,
    note: goingNote(SIGN_IN_LAX_ACCOUNT),
    button: PARTNER.bid,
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
  return PARTNER.live;
}
