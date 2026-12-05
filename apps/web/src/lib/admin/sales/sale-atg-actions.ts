import {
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
 * Which ATG actions a sale offers, from the state staff see. Only a sale ATG owns has any; the
 * rest of the menu is the same for every sale. Who may take them is decided separately, by the
 * capability the ATG routes check.
 */
export function saleAtgActionFacts(
  state: StaffSaleState,
  facts: SaleStaffStateFacts,
  publicUrl: string | null | undefined,
): SaleAtgActionFacts | null {
  const kind = saleOnAtgRefusalKindOf(state, facts);
  if (kind === null) return null;
  return {
    refusal: saleOnAtgRefusal(kind),
    openLots: Math.max(0, (facts.atgLotCount ?? 0) - (facts.atgEndedLotCount ?? 0)),
    closable: state.phase === "bidding_closed" || state.overlay === "changed_on_atg",
    checkable: facts.atgSyncEnabled,
    publicUrl: publicUrl || null,
  };
}
