import { z } from "zod";

/** What the API says about sending one payout now: open with its destination, or closed with why. */
export const sendNowPreviewSchema = z.discriminatedUnion("eligible", [
  z.object({
    eligible: z.literal(true),
    /** The net the person confirms, in pounds as the payout stores it. */
    netAmount: z.string(),
    currency: z.string(),
    /** "Stripe account ending 4821"; the account id itself never reaches the browser. */
    destination: z.string(),
    /** How many transfers pay it: one per sale. */
    transfers: z.number().int().positive(),
  }),
  z.object({ eligible: z.literal(false), code: z.string(), message: z.string() }),
]);
export type SendNowPreview = z.infer<typeof sendNowPreviewSchema>;

/** Where the check for one payout stands, as the panel shows it. */
export type SendNowState =
  | { status: "loading" }
  | { status: "ready"; preview: SendNowPreview }
  | { status: "unavailable" };

export const SEND_NOW_LABEL = "Send now";
export const SEND_NOW_CHECKING = "Checking whether this payout can be sent…";
export const SEND_NOW_UNREACHABLE =
  "We couldn't check whether this payout can be sent. Close the panel and open it again.";

/** "3 transfers, each from its buyer's payment". */
export function sendNowMethod(transfers: number): string {
  return `${transfers} ${transfers === 1 ? "transfer" : "transfers"}, each from its buyer's payment`;
}
export const SEND_NOW_WARNING = "Money that has left can only come back by reversing a transfer.";

export function sendNowTitle(net: string, seller: string): string {
  return `Pay ${net} to ${seller} with Stripe?`;
}

export function sendNowConfirmLabel(net: string): string {
  return `Pay ${net}`;
}

export function sendNowSuccessMessage(net: string, seller: string): string {
  return `Payout of ${net} to ${seller} is on its way`;
}

/** The reason Send now is closed, or null while it is open or still being checked. */
export function sendNowClosedReason(state: SendNowState | null): string | null {
  if (state?.status === "ready") return state.preview.eligible ? null : state.preview.message;
  return state?.status === "unavailable" ? SEND_NOW_UNREACHABLE : null;
}

/** Refusals made before any transfer was attempted: nothing was sent. */
const NOTHING_SENT: ReadonlySet<string> = new Set([
  "stripe_not_configured",
  "no_stripe_account",
  "stripe_setup_incomplete",
  "paid_outside_stripe",
  "no_source_payment",
  "dispute_awaiting_allocation",
  "several_sales",
  "needs_second_person",
  "adjustment_needs_approval",
  "credit_needs_approval",
  "source_lookup_failed",
  "nothing_to_pay",
  "no_sale",
  "outcome_unconfirmed",
  "charge_too_small",
  "unapproved_extra",
  "nothing_to_send",
  "legacy_transfer",
]);

const OPEN_THE_PAYOUT = "Open the payout";
const CHECK_THE_PAYOUT = "Check the payout before doing anything else";

export type SendNowFailureNotice = {
  tone: "danger" | "warning";
  title: string;
  body: string;
  /** The press cannot be repeated from this dialog: the payout has to be looked at again. */
  final: boolean;
  /** The button that closes a final notice and goes on to the payout. */
  next: string;
};

/** How a refused press reads in the dialog, by the API's reason; unknown reasons say what the API said. */
export function sendNowFailureNotice(
  code: string | undefined,
  message: string,
): SendNowFailureNotice {
  if (code === "already_in_flight") {
    return {
      tone: "danger",
      title: message.replace(/\.$/, ""),
      body: "Nothing was sent by you. Check the payout before doing anything else.",
      final: true,
      next: OPEN_THE_PAYOUT,
    };
  }
  if (code === "figures_changed") {
    return {
      tone: "warning",
      title: "The figures changed while you were looking",
      body: "Check the new total and pay again.",
      final: true,
      next: "See the new total",
    };
  }
  if (code === "payout_state_changed" || code === "not_scheduled") {
    return {
      tone: "warning",
      title: "The payout changed",
      body: message,
      final: true,
      next: OPEN_THE_PAYOUT,
    };
  }
  // The API refused before anything was sent: the person can fix what it names and press again.
  if (code !== undefined && NOTHING_SENT.has(code)) {
    return {
      tone: "danger",
      title: "The payout was not sent",
      body: message,
      final: false,
      next: OPEN_THE_PAYOUT,
    };
  }
  // Stripe took the payout out of "scheduled" (declined it, or already holds a transfer for it),
  // so pressing again from this dialog would only be refused; the panel shows it as it is now.
  if (code === "stripe_error" || code === "transfer_blocked") {
    return {
      tone: "danger",
      title: "The payout was not sent",
      body: message,
      final: true,
      next: OPEN_THE_PAYOUT,
    };
  }
  // Anything else, including a reason this screen does not know: money may have moved, so the
  // dialog never says it did not, and it cannot be pressed again.
  return {
    tone: "danger",
    title: CHECK_THE_PAYOUT,
    body: message,
    final: true,
    next: OPEN_THE_PAYOUT,
  };
}
