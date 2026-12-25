import { LotOnBlockPanel } from "@/features/saleroom/components/clerk-console/lot-on-block-panel";
import { setClerkCommandFetchForTests } from "@/features/saleroom/lib/clerk-commands.client";
import type { ClerkLotLiveBidState } from "@/hooks/use-clerk-lot-live-price";
import type {
  AdminPaddleRosterEntry,
  AdminTelephoneBookingRow,
} from "@/lib/data/http/admin.server";
import type { Lot } from "@auction/types";
import { laxDensityAttributes } from "@auction/ui/lax";
import { createRoot } from "react-dom/client";

/**
 * The clerk console's "Lot on block" panel as the console renders it, over a made-up lot (an
 * invented title) and a transport that answers the way the API does for each scenario. Everything
 * else is the real panel, its bid entry hook, the command client and the staff kit, inside the
 * staff shell's scope (its density, theme and canvas).
 */
type Scenario =
  | "normal"
  | "confirm-needed"
  | "confirmed-sent"
  | "timed-out"
  | "telephone-confirm"
  | "above-ceiling"
  | "lot-at-ceiling";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const asked = {
  amount: "56000.00",
  reference: "5000.00",
  referenceKind: "estimate_high",
  factor: "10",
  confirmationToken: "tok-1",
  expiresAt: "2026-12-25T12:05:00Z",
};

/** What the API answers to the paddle bid the clerk sends, by scenario. */
function transport(scenario: Scenario) {
  let sends = 0;
  return async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(String(init.body)) as { largeBidConfirmation?: string };
    switch (scenario) {
      case "above-ceiling":
        return json(400, {
          error: "Bid is above the bid ceiling",
          code: "bid_above_ceiling",
          refusal: { kind: "ceiling", limit: "100000000.00", available: "99999000.00" },
          details: { ceiling: "100000000.00", maxAllowed: "99999000.00" },
        });
      case "lot-at-ceiling":
        return json(400, {
          error: "This lot is at its bid ceiling",
          code: "lot_at_ceiling",
          refusal: { kind: "ceiling", limit: "100000000.00", available: null },
          details: { ceiling: "100000000.00" },
        });
      case "timed-out":
        // The first send is asked for its token; the token has timed out by the time it is sent.
        sends += 1;
        return json(409, {
          error: sends === 1 ? "Confirm this amount" : "This check timed out",
          code: sends === 1 ? "large_bid_confirmation_required" : "large_bid_confirmation_invalid",
          details: { ...asked, confirmationToken: sends === 1 ? "tok-1" : "tok-2" },
        });
      default:
        // Enforce mode: the first send is asked for its token, the one with the token goes through.
        return sent.largeBidConfirmation
          ? json(201, { data: { id: "bid-1" } })
          : json(409, {
              error: "Confirm this amount",
              code: "large_bid_confirmation_required",
              details: asked,
            });
    }
  };
}

const lot = {
  id: "lot-1",
  saleId: "sale-1",
  lotNumber: 12,
  title: "Estuary, evening",
  status: "active",
  currentPrice: "4500",
  startingPrice: "2500.00",
  reservePrice: "4000.00",
  minBidIncrement: "100.00",
  winnerId: null,
  marketingDetails: { estimate: { low: "3000.00", high: "5000.00", currency: "GBP" } },
} as unknown as Lot;

const roster = [{ paddleNumber: 142, displayName: "Jane Doe" }] as AdminPaddleRosterEntry[];
const bookings = [
  {
    id: "booking-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    userName: "Tel buyer",
    userEmail: null,
    status: "confirmed",
    lotIds: ["lot-1"],
  },
] as unknown as AdminTelephoneBookingRow[];

const bid = (price: string, leader: string | null): ClerkLotLiveBidState => ({
  currentPrice: price,
  bidCount: 6,
  leaderUserId: null,
  leaderAmount: leader ? price : null,
  placedVia: null,
  leaderLabel: leader,
});

export function mount(scenario: Scenario) {
  const host = document.getElementById("root");
  if (!host) throw new Error("no root");
  setClerkCommandFetchForTests(transport(scenario));
  const root = createRoot(host);
  const render = (liveBid: ClerkLotLiveBidState) =>
    root.render(
      <div
        data-staff-ui=""
        data-staff-shell=""
        {...laxDensityAttributes("staff")}
        className="min-h-dvh bg-staff-canvas p-4 font-staff text-staff-fg lg:p-8"
      >
        <div className="mx-auto max-w-[680px]">
          <LotOnBlockPanel
            saleId="sale-1"
            currentLotId="lot-1"
            lots={[lot]}
            telephoneBookings={bookings}
            paddleRoster={roster}
            liveBid={liveBid}
            sessionLive
            sessionStatus="live"
          />
        </div>
      </div>,
    );
  render(bid("4500.00", "Paddle 118"));
  // The room's live feed moves the price once the bid lands.
  (window as unknown as { landBid: (price: string, who: string) => void }).landBid = (price, who) =>
    render(bid(price, who));
}

(window as unknown as { mountClerkPanel: typeof mount }).mountClerkPanel = mount;
