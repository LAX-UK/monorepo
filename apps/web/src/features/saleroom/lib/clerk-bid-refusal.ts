import { formatClerkAmount } from "@/features/saleroom/lib/clerk-bid-check";
import { CLERK_BID_REFUSAL_COPY } from "@/features/saleroom/lib/clerk-command-copy";
import { formatSaleroomMoney } from "@/features/saleroom/lib/format-saleroom-money";

/** Which limit stopped a bid the clerk placed, as the API names it. */
export type ClerkBidLimitKind =
  | "paddle"
  | "telephone"
  | "registration"
  | "per_lot"
  | "authorisation_total"
  | "organisation"
  /** The amount is over the lot's bid ceiling. */
  | "ceiling"
  /** The lot's next bid is itself over the ceiling, so no amount fits. */
  | "lot_at_ceiling";

/** The limits shared across lots, of which the clerk sees only the room left on this lot. */
type SharedClerkBidLimitKind = "organisation" | "authorisation_total";

/**
 * A paddle or telephone bid a limit refused. For a cap on this bid or this lot, the cap. For a
 * limit shared across lots (the organisation's own limit, or a buyer agent's total authorisation)
 * the API sends only the room left on this lot: the total would reveal the bidder's exposure on
 * other lots.
 */
export type ClerkBidLimitRefusal =
  | {
      kind: Exclude<ClerkBidLimitKind, SharedClerkBidLimitKind>;
      /** Pounds, as a decimal string. */
      limit: string;
      available: string | null;
    }
  | { kind: SharedClerkBidLimitKind; limit: null; available: string };

const KINDS = new Set<string>([
  "paddle",
  "telephone",
  "registration",
  "per_lot",
  "authorisation_total",
  "organisation",
  "ceiling",
]);
const MONEY = /^\d+(\.\d{1,2})?$/;

const money = (value: unknown): value is string => typeof value === "string" && MONEY.test(value);

/**
 * The refusal in an API answer, or `null` when the answer is not a limit refusal. The API calls
 * both ceiling refusals `ceiling`; pass the answer's `code` to tell the lot at its ceiling apart.
 */
export function readClerkBidLimitRefusal(
  value: unknown,
  code?: string,
): ClerkBidLimitRefusal | null {
  if (!value || typeof value !== "object") return null;
  const { kind, limit, available } = value as Record<string, unknown>;
  if (typeof kind !== "string" || !KINDS.has(kind)) return null;
  if (kind === "organisation" || kind === "authorisation_total") {
    // Any total the answer carries is dropped, so it can never be shown.
    return money(available) ? { kind, limit: null, available } : null;
  }
  if (!money(limit)) return null;
  if (kind === "ceiling") {
    return {
      kind: code === "lot_at_ceiling" ? "lot_at_ceiling" : "ceiling",
      limit,
      available: money(available) ? available : null,
    };
  }
  return {
    kind: kind as Exclude<ClerkBidLimitKind, SharedClerkBidLimitKind>,
    limit,
    available: money(available) ? available : null,
  };
}

/**
 * What the clerk is told when a limit refused a paddle or telephone bid: whose bid, which limit
 * and how much it allows, and what to do next. Shown as a Notice above the bid form until the
 * clerk changes the bid or places another, never as a toast.
 */
export function clerkBidRefusalNotice(input: {
  refusal: ClerkBidLimitRefusal;
  /** "Paddle 142", or the telephone bidder's name. */
  bidder: string;
  amount: number;
  currency: string;
}): { title: string; body: string } {
  const { refusal, currency } = input;
  const copy = CLERK_BID_REFUSAL_COPY;
  const isCeiling = refusal.kind === "ceiling" || refusal.kind === "lot_at_ceiling";
  // The ceiling's words are the design's, which write whole pounds without pence.
  const format = (amount: string | number) =>
    isCeiling ? formatClerkAmount(amount, currency) : formatSaleroomMoney(amount, currency);
  let reason: string;
  switch (refusal.kind) {
    case "ceiling":
      reason = copy.reason.ceiling(format(input.amount), format(refusal.limit));
      break;
    case "lot_at_ceiling":
      reason = copy.reason.lot_at_ceiling(format(refusal.limit));
      break;
    case "organisation":
    case "authorisation_total":
      // A shared limit names no amount: only the room it leaves on this lot.
      reason = `${copy.reason[refusal.kind]} ${
        Number.parseFloat(refusal.available) > 0
          ? copy.room(format(refusal.available))
          : copy.noRoom
      }`;
      break;
    default:
      reason = copy.reason[refusal.kind](format(refusal.limit));
  }
  return {
    title: copy.title(input.bidder, format(input.amount)),
    body: `${reason} ${copy.next[refusal.kind]}`,
  };
}
