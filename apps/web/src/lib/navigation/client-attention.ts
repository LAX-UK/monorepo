import { payHref } from "@/lib/pay/pay-links";
import { formatMoney } from "@/lib/ui/format";
import type { BidderAttentionGroup } from "@auction/domain";
import { CLIENT_ROUTES } from "./client-routes";

/**
 * What is waiting for the person across their Bid pages. It drives the header chip and the
 * counts in the account menu and sub-navigation, so all three always agree.
 */
export type ClientAttention = {
  /**
   * Lots in a live sale where someone has outbid them, soonest to close first, by catalogue
   * number ("14"); `null` for a lot not numbered yet.
   */
  outbidLots: readonly (string | null)[];
  /**
   * The lot id behind each entry of `outbidLots`, in the same order (`null` when the bid row has
   * no lot). The header uses it to drop a lot the moment it closes. Optional so the shared frame,
   * which only counts `outbidLots`, carries no default for it.
   */
  outbidLotIds?: readonly (string | null)[];
  /** Won lots still to pay for, whether or not they can be paid yet. */
  paymentsDue: number;
  /**
   * Set when something is owed and all of it is held, so nothing can be paid yet, and says why:
   * `documents` when the person has to supply something, `review` when the checks are with us,
   * `closed` when the organisation that owes is rejected or archived (no check is running; it
   * cannot pay online at all). Absent when something can be paid, or nothing is owed.
   */
  paymentsHold?: "documents" | "review" | "closed";
  /**
   * Lots inside a bank transfer that has delivered part of its payment: what is still to send
   * for them (whole pence) and which lots they are. They are owed, but not a payment to start.
   */
  stillToSend: { count: number; pence: number; lotIds: readonly string[] };
  unreadNotifications: number;
  /**
   * The same prompts named by the work, with a link and a count per kind. The chip, the menu and
   * the Needs action list can say "Outbid on Estuary, evening" instead of a lot number that
   * repeats across sales.
   */
  groups: readonly BidderAttentionGroup[];
};

export const NO_ATTENTION: ClientAttention = {
  outbidLots: [],
  paymentsDue: 0,
  stillToSend: { count: 0, pence: 0, lotIds: [] },
  unreadNotifications: 0,
  groups: [],
};

/** How a count reads next to a page's name. */
export type AttentionCount = {
  value: number;
  /** Outbid is urgent while the sale runs; everything else is a plain to-do. */
  tone: "danger" | "neutral";
  /** The count in words ("1 outbid", "2 to pay"), for screen readers and the menu. */
  label: string;
  /** The menu shows a to-pay count as words, the others as a badge. */
  menuStyle: "badge" | "text";
};

type CountRule = (attention: ClientAttention) => AttentionCount | null;

function count(
  value: number,
  tone: AttentionCount["tone"],
  label: string,
  menuStyle: AttentionCount["menuStyle"] = "badge",
): AttentionCount | null {
  return value > 0 ? { value, tone, label, menuStyle } : null;
}

/** Which menu entries carry a count, keyed by the entry id in the client nav model. */
const COUNT_RULES: Readonly<Record<string, CountRule>> = {
  bids: (a) => count(a.outbidLots.length, "danger", `${a.outbidLots.length} outbid`),
  purchases: (a) => {
    const toPay = a.paymentsDue + a.stillToSend.count;
    return count(toPay, "neutral", `${toPay} to pay`, "text");
  },
  notifications: (a) => count(a.unreadNotifications, "neutral", `${a.unreadNotifications} unread`),
};

/** The count for one menu entry, or `null` when nothing there is due. */
export function attentionCountFor(
  itemId: string,
  attention: ClientAttention,
): AttentionCount | null {
  return COUNT_RULES[itemId]?.(attention) ?? null;
}

/** The header chip: one short, urgent prompt with a link to where it is resolved. */
export type AttentionChip = {
  kind: "outbid" | "payment-due" | "still-to-send" | "payment-on-hold";
  /** "Outbid on Harbour at Dawn", or "Outbid on 2 lots" when several are waiting. */
  label: string;
  href: string;
  /** What assistive technology hears: the full text, even when the chip truncates it. */
  accessibleName: string;
};

type ChipRule = {
  kind: AttentionChip["kind"];
  /** Truthy when the rule applies. */
  applies: (attention: ClientAttention) => unknown;
  chip: (attention: ClientAttention) => Omit<AttentionChip, "kind">;
};

/** A chip that says where it goes, so assistive technology hears "<label>. Go to <place>". */
function chipTo(label: string, href: string, place: string): Omit<AttentionChip, "kind"> {
  return { label, href, accessibleName: `${label}. Go to ${place}` };
}

const toPurchases = (label: string) => chipTo(label, CLIENT_ROUTES.purchases, "Purchases");

/** Where the several outbid lots are resolved together. */
const OUTBID_LIST_HREF = `${CLIENT_ROUTES.bids}?tab=active`;

/**
 * The chip names the work, not the lot number, which repeats across sales. One lot links straight
 * to its price block; several collapse to a count and link to My bids.
 */
function outbidChip(attention: ClientAttention): Omit<AttentionChip, "kind"> {
  const group = attention.groups.find((candidate) => candidate.kind === "outbid");
  const only = group?.items.length === 1 ? group.items[0] : undefined;
  const count = group?.count ?? attention.outbidLots.length;
  if (only) return chipTo(`Outbid on ${only.title}`, only.url, "the lot");
  return chipTo(
    count === 1 ? "Outbid on 1 lot" : `Outbid on ${count} lots`,
    OUTBID_LIST_HREF,
    "My bids",
  );
}

/** A transfer that has delivered part of a payment: one lot opens its transfer details, several open Purchases. */
function stillToSendChip(attention: ClientAttention): Omit<AttentionChip, "kind"> {
  const { pence, lotIds } = attention.stillToSend;
  const label = `${formatMoney(pence / 100)} still to send`;
  const [only] = lotIds;
  return only !== undefined && lotIds.length === 1
    ? chipTo(label, payHref([only]), "the transfer details")
    : toPurchases(label);
}

/** In priority order: being outbid wins while a sale is live; the account's checks, then payment, wait a little longer. */
const CHIP_RULES: readonly ChipRule[] = [
  {
    kind: "outbid",
    applies: (a) => a.outbidLots.length > 0,
    chip: outbidChip,
  },
  {
    // While checks are open nothing can be paid, so the chip says what is held and why rather
    // than asking for a payment that cannot be made. It is about purchases only: it never
    // speaks for a sale registration or identity check, which the sale page reports itself.
    kind: "payment-on-hold",
    applies: (a) => a.paymentsDue > 0 && a.paymentsHold,
    // One phrase for a held purchase across LAX, "Payment on hold" (Purchases, Pay and LAX Account
    // Home say the same). A closed organisation is not on hold, so it says what is true instead.
    chip: (a) =>
      toPurchases(
        a.paymentsHold === "closed"
          ? "Payments closed for this account"
          : a.paymentsHold === "documents"
            ? "Payment on hold: send documents"
            : "Payment on hold",
      ),
  },
  {
    kind: "payment-due",
    applies: (a) => a.paymentsDue > 0,
    chip: () => toPurchases("Payment due"),
  },
  {
    // Last, because a payment still to start is the more pressing ask.
    kind: "still-to-send",
    applies: (a) => a.stillToSend.count > 0,
    chip: stillToSendChip,
  },
];

/** The chip to show, or `null` when nothing is pressing. */
export function attentionChip(attention: ClientAttention): AttentionChip | null {
  const rule = CHIP_RULES.find((candidate) => candidate.applies(attention));
  return rule ? { kind: rule.kind, ...rule.chip(attention) } : null;
}
