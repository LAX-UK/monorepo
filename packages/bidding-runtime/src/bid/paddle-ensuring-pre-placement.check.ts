import type { Result } from "neverthrow";
import type { BidError } from "../bid-error.js";
import type { PlaceBidInput } from "../ports.js";
import type { IBidPrePlacementCheck } from "./bid-pre-placement.validator.js";
import type { ISalePaddleEnsurer } from "./sale-paddle-ensurer.js";

/**
 * Gives the bidder their sale paddle once the placement checks pass and before the bid runs.
 * The paddle is written in its own short transaction, outside the bid's, so it can never hold up
 * or undo a bid. A bid refused later (too low, say) leaves a paddle with a bidder who has no bid,
 * which is harmless.
 */
export class PaddleEnsuringPrePlacementCheck implements IBidPrePlacementCheck {
  constructor(
    private readonly inner: IBidPrePlacementCheck,
    private readonly paddles: ISalePaddleEnsurer,
  ) {}

  async validate(input: PlaceBidInput): Promise<Result<void, BidError>> {
    const checked = await this.inner.validate(input);
    if (checked.isErr()) return checked;
    await this.paddles.ensure({
      userId: input.placedByUserId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      lotId: input.lotId,
      saleId: input.placement?.saleId ?? null,
    });
    return checked;
  }
}
