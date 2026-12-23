import type { AtgLotOutcome, LotStatus } from "@auction/types";
import {
  type SaleStaffStateFacts,
  type StaffSaleBucket,
  saleStaffState,
} from "./sale-staff-state.js";

/** What staff read on a lot that sells on ATG, in the words of its sale's state. */
export type StaffLotPhase = "upcoming" | "live" | "closed" | "sold" | "not_sold";

/**
 * The state staff see for a lot of a sale ATG owns. `status` is the LAX lot status that state
 * counts as, so tabs, cards and counts group these lots with the lots LAX runs: Upcoming is
 * Scheduled, Live is Live, and Closed, Sold and Not sold are Ended.
 */
export type StaffLotState = {
  phase: StaffLotPhase;
  status: Extract<LotStatus, "scheduled" | "active" | "ended">;
};

const UPCOMING: StaffLotState = { phase: "upcoming", status: "scheduled" };
const LIVE: StaffLotState = { phase: "live", status: "active" };
const CLOSED: StaffLotState = { phase: "closed", status: "ended" };

/** What ATG reports of one lot of a sale ATG owns, as the staff list carries it. */
export type LotStaffRead = {
  /** The facts of the lot's sale, which decide its state at the time of reading. */
  sale: SaleStaffStateFacts;
  outcome: AtgLotOutcome;
  /** The hammer in major units ("9200.00"); null unless the lot sold. */
  hammerPrice: string | null;
  /** Bids ATG reports on the lot. */
  numberOfBids: number;
};

/**
 * The state staff see for a lot that is on ATG, from its sale's bucket and what ATG reported of
 * the lot. A lot's result is final only once the auction is closed, so while the sale is live a
 * lot ATG has ended reads Closed, as it does for the public. A lot that is not on ATG, or whose
 * sale is not ATG-owned, has no ATG state: null, and LAX's own status stands.
 *
 * The SQL twin is `lotStaffStatusSql` in the persistence package; keep them together.
 */
export function atgLotStaffState(
  saleBucket: StaffSaleBucket,
  outcome: AtgLotOutcome,
): StaffLotState | null {
  switch (saleBucket) {
    case "upcoming":
      return UPCOMING;
    case "live":
      return outcome === "open" ? LIVE : CLOSED;
    case "ended":
      if (outcome === "sold") return { phase: "sold", status: "ended" };
      return outcome === "not_sold" ? { phase: "not_sold", status: "ended" } : CLOSED;
    default:
      return null;
  }
}

/** The state of a lot read from the API: its sale's rule at `now`, then the lot's own outcome. */
export function staffLotStateOf(read: LotStaffRead, now: Date): StaffLotState | null {
  return atgLotStaffState(saleStaffState(read.sale, now).bucket, read.outcome);
}
