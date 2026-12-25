import { CLERK_BID_CHECK_COPY } from "@/features/saleroom/lib/clerk-command-copy";
import { formatLotMoney } from "@/lib/lot-page/lot-money";
import {
  type LargeBidCheck,
  largeBidCheckFor,
  largeBidCheckFromDetails,
  minorUnitsToMoneyString,
} from "@auction/domain";

/**
 * The second yes for a paddle or telephone amount far above what the lot is expected to make. The
 * rule and the check are the bidder dialog's (`@auction/domain`); this file is the clerk's side:
 * which answers ask for it, and the words of the inline warning.
 */

/** The API codes that ask for the check. The second means the token sent no longer matched. */
const ASKS = {
  large_bid_confirmation_required: false,
  large_bid_confirmation_invalid: true,
} as const;

/** A typed amount in pounds as the money string the rules compare ("56000.00"). */
export function poundsToMoneyString(pounds: number): string {
  return minorUnitsToMoneyString(BigInt(Math.round(pounds * 100)));
}

/**
 * The money as the design writes it in the console: whole pounds carry no pence. It is the lot
 * page's formatter (`formatMoneyMajor` is the email package's: it has no whole-pounds form and the
 * web app does not depend on it).
 */
export function formatClerkAmount(amount: string | number, currency: string): string {
  return formatLotMoney(
    typeof amount === "number" ? poundsToMoneyString(amount) : amount,
    currency,
  );
}

/**
 * The check to show before anything is sent, so a clerk sees it from the first deploy, while the
 * server is still only counting. The server decides: a check it asks for is shown too.
 */
export function clerkBidCheckBeforeSend(input: {
  amount: number;
  /** The lowest amount the console would accept now. */
  nextBid: number | null;
  startingPrice: string | null | undefined;
  estimateHigh: string | null | undefined;
}): LargeBidCheck | null {
  if (!Number.isFinite(input.amount) || input.nextBid === null) return null;
  return largeBidCheckFor({
    amount: poundsToMoneyString(input.amount),
    nextBid: poundsToMoneyString(input.nextBid),
    startingPrice: input.startingPrice || "0",
    estimateHigh: input.estimateHigh || null,
  });
}

/** The check an API answer asks for, or `null` when the answer is not one that asks. */
export function clerkBidCheckFromAnswer(
  code: string | undefined,
  details: unknown,
  sentToken: boolean,
): LargeBidCheck | null {
  if (!code || !Object.hasOwn(ASKS, code) || !details || typeof details !== "object") return null;
  const strings: Record<string, string> = {};
  for (const [key, value] of Object.entries(details)) {
    if (typeof value === "string") strings[key] = value;
  }
  return largeBidCheckFromDetails(strings, sentToken || ASKS[code as keyof typeof ASKS]);
}

export type ClerkBidCheckView = {
  /** Changes whenever a different check is asked: another amount, or the same one asked again. */
  identity: string;
  /** The warning line, which is also the notice's title. */
  message: string;
  expiredLine: string | null;
  confirmLabel: string;
  changeLabel: string;
};

export function clerkBidCheckView(check: LargeBidCheck, currency: string): ClerkBidCheckView {
  const money = (amount: string) => formatClerkAmount(amount, currency);
  const message = CLERK_BID_CHECK_COPY.body(
    money(check.amount),
    check.referenceKind === "estimate_high" ? "high estimate" : "next bid",
    money(check.reference),
  );
  const expiredLine = check.expired ? CLERK_BID_CHECK_COPY.expired : null;
  return {
    identity: [check.amount, check.expired, check.token].join("|"),
    message,
    expiredLine,
    confirmLabel: CLERK_BID_CHECK_COPY.confirm(money(check.amount)),
    changeLabel: CLERK_BID_CHECK_COPY.change,
  };
}
