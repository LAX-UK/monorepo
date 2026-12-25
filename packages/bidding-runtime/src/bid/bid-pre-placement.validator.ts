import {
  buyerEntityCanBid,
  isOperatorPlacement,
  organisationBidRefusalMessage,
} from "@auction/domain";
import type { ILegalEntityRepository, ISaleModeLookup } from "@auction/persistence/interfaces";
import { saleModeAllowsBidding } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { BidError } from "../bid-error.js";
import type { IBidEligibility, PlaceBidInput } from "../ports.js";
import type { IBidAmountGuard } from "./bid-amount-guard.js";

/**
 * The checks every placement passes before its transaction: the sale accepts bids, the bidding
 * gates (identity, registration, limits) allow it, and the buying organisation may bid. Any path
 * that commits a bidder to a bid or a maximum runs this one check.
 */
export interface IBidPrePlacementCheck {
  validate(input: PlaceBidInput): Promise<Result<void, BidError>>;
}

export class BidPrePlacementValidator implements IBidPrePlacementCheck {
  constructor(
    private readonly saleModeLookup: ISaleModeLookup | null,
    private readonly legalEntityRepository: ILegalEntityRepository | null,
    private readonly bidEligibility: IBidEligibility | null,
    /** The ceiling and the large-bid confirmation, checked early on the lot as it stands. */
    private readonly amountGuard: IBidAmountGuard | null = null,
  ) {}

  async validate(input: PlaceBidInput): Promise<Result<void, BidError>> {
    const {
      placedByUserId,
      buyerLegalEntityId,
      lotId,
      amount,
      maxAutoBidAmount,
      autoBidStepAmount,
      placement: bidPlacement,
    } = input;

    if (this.saleModeLookup) {
      const saleMode = await this.saleModeLookup.findSaleModeForLot(lotId);
      const placedVia = bidPlacement?.placedVia ?? null;
      if (saleMode && !saleModeAllowsBidding(saleMode) && !isOperatorPlacement(placedVia)) {
        return err(new BidError("Lot is not accepting bids", 400));
      }
    }

    if (this.bidEligibility) {
      const elig = await this.bidEligibility.assertCanPlaceBid({
        placedByUserId,
        buyerLegalEntityId,
        lotId,
        amount,
        ...(maxAutoBidAmount !== undefined ? { maxAutoBidAmount } : {}),
        ...(autoBidStepAmount !== undefined ? { autoBidStepAmount } : {}),
        ...(bidPlacement?.placedVia != null ? { placedVia: bidPlacement.placedVia } : {}),
        ...(bidPlacement?.telephoneBookingId != null
          ? { telephoneBookingId: bidPlacement.telephoneBookingId }
          : {}),
        ...(bidPlacement?.saleId != null ? { saleId: bidPlacement.saleId } : {}),
        ...(bidPlacement?.paddleNumber != null ? { paddleNumber: bidPlacement.paddleNumber } : {}),
      });
      if (elig.isErr()) {
        return err(elig.error);
      }
    }

    if (this.legalEntityRepository) {
      const ent = await this.legalEntityRepository.findById(buyerLegalEntityId);
      if (!ent) {
        return err(new BidError("Buyer legal entity not found", 404));
      }
      if (!buyerEntityCanBid(ent.status)) {
        return err(
          new BidError(
            organisationBidRefusalMessage(ent.status) ??
              "Buyer legal entity is not authorised to bid",
            403,
            "entity_not_authorised_to_bid",
          ),
        );
      }
    }

    if (this.amountGuard) {
      try {
        await this.amountGuard.assertBeforeTransaction(input);
      } catch (e) {
        if (e instanceof BidError) return err(e);
        throw e;
      }
    }

    return ok(undefined);
  }
}
