import {
  ATG_POLL_AFTER_CLOSE_MS,
  type SaleStaffStateFacts,
  type StaffSaleState,
  saleOnAtgRefusalKindOf,
} from "@auction/domain";
import { saleOnAtgRefusal } from "@auction/types";

/** What the actions on a sale that ATG owns depend on. Null for any other sale. */
export type SaleAtgActionFacts = {
  /** Why publish, cancel and delete are refused: the sentence the server returns for the state. */
  refusal: string;
  /** Bidding has finished, or ATG changed the auction: the sale is ready to be closed on ATG. */
  closable: boolean;
  /** Lots ATG has not yet reported ended; the close confirm warns about them. */
  openLots: number;
  /** The sync runs in this environment, so a fresh check of ATG can be asked for. */
  checkable: boolean;
  /** The sale's page on LAX Auctions, once staff have entered its link. */
  publicUrl: string | null;
};

/**
 * The sale's setup is on ATG's side, so the page shows no setup checklist: ATG owns it, or holds a
 * draft that is on its way (not sent, waiting for approval, approved). An ATG auction that ended
 * with nothing sold is back to being a draft to finish for lax.bid, so its checklist shows.
 */
export function saleSetupIsOnAtg(state: StaffSaleState): boolean {
  if (state.runsOn === "atg") return true;
  return state.atgStep !== undefined && state.atgStep !== "closed_unsold";
}

/** The sync only polls published auctions and those closed within the polling window. */
function isPolled(facts: SaleStaffStateFacts, now: Date): boolean {
  if (facts.atgRemoteStatus === "published") return true;
  if (facts.atgRemoteStatus !== "closed" || !facts.atgClosedAt) return false;
  return now.getTime() - new Date(facts.atgClosedAt).getTime() <= ATG_POLL_AFTER_CLOSE_MS;
}

/**
 * Which ATG actions a sale offers, from the state staff see. Only a sale ATG owns has any; the
 * rest of the menu is the same for every sale. Who may take them is decided separately, by the
 * capability the ATG routes check.
 */
export function saleAtgActionFacts(
  state: StaffSaleState,
  facts: SaleStaffStateFacts,
  publicUrl: string | null | undefined,
  now: Date,
): SaleAtgActionFacts | null {
  const kind = saleOnAtgRefusalKindOf(state, facts);
  if (kind === null) return null;
  return {
    refusal: saleOnAtgRefusal(kind),
    openLots: Math.max(0, (facts.atgLotCount ?? 0) - (facts.atgEndedLotCount ?? 0)),
    closable: state.phase === "bidding_closed" || state.overlay === "changed_on_atg",
    checkable: facts.atgSyncEnabled && isPolled(facts, now),
    publicUrl: publicUrl || null,
  };
}
