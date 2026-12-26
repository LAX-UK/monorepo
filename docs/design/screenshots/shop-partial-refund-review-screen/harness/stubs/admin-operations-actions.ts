import type { AdminPayoutRefundReview } from "@auction/shop-contracts";

/**
 * The server actions the payouts screen calls, answering from the scenario the harness page is
 * showing (`window.__scenario`) the way the API does for each state.
 */
type Scenario = {
  /** What loading a payout returns, by payout id; `"pending"` never answers, `"failed"` fails. */
  load: Record<string, AdminPayoutRefundReview | "pending" | "failed">;
  /** What the review request answers; `"pending"` never answers. */
  review: "ok" | "pending" | "conflict" | "forbidden" | "network" | "step_up";
  /** What loading returns after a conflict (the figures as they are now). */
  reloaded?: AdminPayoutRefundReview;
};

declare global {
  interface Window {
    __scenario: Scenario;
    __loads: number;
  }
}

const never = () => new Promise<never>(() => undefined);

export async function loadPayoutRefundReview(payoutId: string) {
  window.__loads = (window.__loads ?? 0) + 1;
  const scenario = window.__scenario;
  const answer =
    window.__loads > 1 && scenario.reloaded ? scenario.reloaded : scenario.load[payoutId];
  if (answer === "pending") return never();
  if (!answer || answer === "failed") return { status: "failed" as const };
  return { status: "ok" as const, data: answer };
}

export async function reviewPayoutRefund() {
  const answer = window.__scenario.review;
  if (answer === "pending") return never();
  if (answer === "conflict") {
    return {
      ok: false as const,
      kind: "conflict" as const,
      code: "shop.figures_changed",
      message: "This payout changed while you were reviewing it",
    };
  }
  if (answer === "forbidden") return { ok: false as const, kind: "forbidden" as const };
  if (answer === "network") {
    return { ok: false as const, kind: "failed" as const, message: "Action failed. Try again." };
  }
  if (answer === "step_up") {
    return {
      ok: false as const,
      kind: "step_up_required" as const,
      message: "Recent authentication is required for this action",
    };
  }
  return {
    ok: true as const,
    data: {
      payoutId: "x",
      status: "due",
      refundedPence: 6000,
      netPence: 34000,
      cancelled: false,
      owedBack: false,
      held: false,
    },
  };
}

export async function markPayoutPaid() {
  return { ok: true as const, data: { id: "x", status: "paid" } };
}
