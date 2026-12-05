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

export const SEND_NOW_METHOD = "Stripe · 1 transfer, from its buyer's payment";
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

export type SendNowFailureNotice = {
  tone: "danger" | "warning";
  title: string;
  body: string;
  /** The press cannot be repeated from this dialog: the payout has to be looked at again. */
  final: boolean;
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
    };
  }
  if (code === "figures_changed") {
    return {
      tone: "warning",
      title: "The figures changed while you were looking",
      body: "Check the new total and pay again.",
      final: true,
    };
  }
  if (code === "payout_state_changed") {
    return { tone: "warning", title: "The payout changed", body: message, final: true };
  }
  // Stripe took the payout out of "scheduled" (declined it, or already holds a transfer for it),
  // so pressing again from this dialog would only be refused; the panel shows it as it is now.
  const movedOn = code === "stripe_error" || code === "transfer_blocked";
  return { tone: "danger", title: "The payout was not sent", body: message, final: movedOn };
}
