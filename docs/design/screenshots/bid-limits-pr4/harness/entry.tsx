import { LotBidDialog } from "@/components/lot-page/bid/bid-dialog";
import type { BidSubmitOutcome } from "@/lib/lot-page/bid-dialog/bid-submitter";
import { createRoot } from "react-dom/client";

/**
 * The bid dialog as the lot page opens it, over a made-up lot (an invented title and artist) and a
 * submitter that answers the way the server does for each scenario. Everything else is the real
 * dialog, its state machine and the kit.
 */
type Scenario =
  | "loading"
  | "error"
  | "refused-above-ceiling"
  | "refused-lot-at-ceiling"
  | "confirm-needed"
  | "confirm-expired"
  | "success";

const money = (amount: string) => {
  const n = Number(amount);
  return `£${n.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
};

const askedDetails = (token: string) => ({
  amount: "125000.00",
  reference: "9000.00",
  referenceKind: "estimate_high",
  factor: "10",
  confirmationToken: token,
  expiresAt: "2026-12-21T12:05:00Z",
});

const refused = (code: string, details: Record<string, string>): BidSubmitOutcome => ({
  ok: false,
  failure: { kind: "refused", refusal: { code: code as never, details } },
});

function answer(scenario: Scenario): () => Promise<BidSubmitOutcome> {
  switch (scenario) {
    case "loading":
      return () => new Promise<BidSubmitOutcome>(() => undefined);
    case "error":
      return async () => ({ ok: false, failure: { kind: "unreachable" } });
    case "refused-above-ceiling":
      return async () =>
        refused("above_ceiling", { ceiling: "100000000.00", maxAllowed: "99999000.00" });
    case "refused-lot-at-ceiling":
      // As the API maps `lot_at_ceiling`: the ceiling, and the reason that tells the two apart.
      return async () =>
        refused("above_ceiling", { ceiling: "100000000.00", reason: "lot_at_ceiling" });
    case "confirm-needed":
      // Enforce mode: the server asks, the dialog hands the token back, the bid goes through.
      return async () => ({ ok: true, bid: null });
    case "confirm-expired": {
      let n = 0;
      return async () => refused("large_bid_confirm", askedDetails(`tok-${++n}`));
    }
    case "success":
      return async () => ({ ok: true, bid: null });
  }
}

export function mount(scenario: Scenario) {
  const host = document.getElementById("root");
  if (!host) throw new Error("no root");
  createRoot(host).render(
    <LotBidDialog
      open
      session={1}
      start="next"
      modes={["next", "maximum"]}
      lot={{
        id: "lot-1",
        auctionType: "english",
        // A lot already at its limit is one whose next bid is above the ceiling.
        currentPrice: scenario === "refused-lot-at-ceiling" ? "99999900.00" : "7000.00",
        startingPrice: "4200.00",
        minBidIncrement: "250.00",
      }}
      display={{ lotNumber: 12, title: "Estuary, evening", artistName: "Anna Whitcombe" }}
      terms={{ kind: "flat", rate: "0.25" }}
      agentLimitLeft={null}
      estimateHigh="9000"
      accountName={null}
      scheduled={false}
      legalEntityId="entity-1"
      submitter={{ submit: answer(scenario) }}
      format={{ money }}
      onOpenChange={() => undefined}
      onPlaced={() => undefined}
      registerHref={null}
    />,
  );
}

(window as unknown as { mountBidDialog: typeof mount }).mountBidDialog = mount;
