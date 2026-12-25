import { AbsenteeBidService as RuntimeAbsenteeBidService } from "@auction/bidding-runtime";
import type {
  IBidAmountGuard,
  IBidAuthority,
  IBidIdentityEligibilityGate,
  IBidderSuspensionGate,
  IBiddingLimitGate,
  ISalePaddleEnsurer,
  SaleRegistrationBidGate,
} from "@auction/bidding-runtime";
import type {
  IAbsenteeBidRepository,
  ISaleModeLookup,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { IBidRepository } from "@auction/persistence/interfaces";
import type { ILotRepository } from "@auction/persistence/interfaces";
import type { Bid } from "@auction/types";
import type { Result } from "neverthrow";
import type {
  AbsenteeBidServiceError,
  IAbsenteeBidService,
  ScheduledMaximumResult,
} from "./interfaces/absentee-bid-service.js";
import type { IBidPlacer, PlaceBidInput } from "./interfaces/place-bid.js";
import { type ScheduledMaximum, toScheduledMaximum } from "./interfaces/scheduled-maximum.js";

export type { AbsenteeBidServiceError } from "./interfaces/absentee-bid-service.js";

function toBidPlacer(bidService: IBidPlacer): import("@auction/bidding-runtime").IBidPlacer {
  return {
    placeBid: (input) =>
      bidService.placeBid(input as PlaceBidInput) as Promise<
        Result<Bid, import("@auction/bidding-runtime").BidPlacementError>
      >,
  };
}

/** API-facing absentee service; delegates replay/scheduling to shared bidding runtime. */
export class AbsenteeBidService implements IAbsenteeBidService {
  private readonly inner: RuntimeAbsenteeBidService;

  constructor(
    private readonly absenteeBidRepo: IAbsenteeBidRepository,
    bidService: IBidPlacer,
    lotRepo: ILotRepository,
    legalEntityRepository: ILegalEntityRepository,
    bidRepo: IBidRepository | null,
    identityEligibilityGate: IBidIdentityEligibilityGate | null,
    bidAuthority: IBidAuthority,
    biddingLimitGate?: IBiddingLimitGate,
    saleRegistrationGate: Pick<SaleRegistrationBidGate, "assertCanBid"> | null = null,
    suspensionGate: IBidderSuspensionGate | null = null,
    transactionRunner: ITransactionRunner | null = null,
    saleModeLookup: ISaleModeLookup | null = null,
    now?: (() => Date) | undefined,
    paddles?: ISalePaddleEnsurer,
    amountGuard: IBidAmountGuard | null = null,
  ) {
    this.inner = new RuntimeAbsenteeBidService(
      absenteeBidRepo,
      toBidPlacer(bidService),
      lotRepo,
      legalEntityRepository,
      bidRepo,
      identityEligibilityGate,
      bidAuthority,
      biddingLimitGate,
      saleRegistrationGate,
      suspensionGate,
      transactionRunner,
      saleModeLookup,
      now,
      paddles,
      amountGuard,
    );
  }

  schedule(
    input: Parameters<IAbsenteeBidService["schedule"]>[0],
  ): Promise<Result<ScheduledMaximumResult, AbsenteeBidServiceError>> {
    return this.inner.schedule(input);
  }

  async listScheduledForLot(lotId: string): Promise<ScheduledMaximum[]> {
    return (await this.absenteeBidRepo.listScheduledForLot(lotId)).map(toScheduledMaximum);
  }

  expireStaleExecutingLeases(): Promise<void> {
    return this.inner.expireStaleExecutingLeases();
  }

  replayScheduledForLot(lotId: string): Promise<void> {
    return this.inner.replayScheduledForLot(lotId);
  }
}

/** @deprecated use AbsenteeBidService — kept for tests importing runtime directly */
export { RuntimeAbsenteeBidService };
