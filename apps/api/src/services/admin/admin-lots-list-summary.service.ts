import type { IAdminReviewTaskReader, ILotRepository } from "@auction/persistence/interfaces";

/** Active lots ending within this window count toward the "Ending soon" lens badge. */
export const LOTS_ENDING_SOON_HOURS = 72;

export type AdminLotsLensCounts = {
  all: number;
  draft: number;
  /** Lots on a sale that has not started. */
  upcoming: number;
  live: number;
  ended: number;
  /** Lots taken out of their sale (stored as cancelled). */
  withdrawn: number;
  ending: number;
  attention: number;
};

export type AdminLotsListSummary = {
  liveCount: number;
  draftCount: number;
  endingSoonCount: number;
  needsAttentionCount: number;
  endedCount: number;
  /** Lots that have left draft (scheduled, live, ended, etc.). */
  publishedCount: number;
  totalHammerValue: string;
  lensCounts: AdminLotsLensCounts;
};

export class AdminLotsListSummaryService {
  constructor(
    private readonly lotRepo: ILotRepository,
    private readonly reviewTaskReader: IAdminReviewTaskReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getSummary(): Promise<AdminLotsListSummary> {
    // Counts read a lot on ATG by what ATG reports of its sale, as the list's status filter does.
    const staffNow = this.now();
    const [
      liveCount,
      draftCount,
      endingSoonCount,
      draftMissingPhotos,
      withdrawalsPending,
      endedCount,
      hammer,
      lensAll,
      lensLive,
      lensDraft,
      lensEnding,
      lensUpcoming,
      lensEnded,
      lensWithdrawn,
    ] = await Promise.all([
      this.lotRepo.countMatching({ status: "active", staffNow }),
      this.lotRepo.countMatching({ status: "draft", staffNow }),
      this.lotRepo.countMatching({
        status: "active",
        endingWithinHours: LOTS_ENDING_SOON_HOURS,
      }),
      this.lotRepo.countMatching({ status: "draft", needsPhotos: true, staffNow }),
      this.reviewTaskReader.countPendingAdminReviewTasks("lot_withdrawal_request"),
      this.lotRepo.countMatching({ status: "ended", staffNow }),
      this.lotRepo.sumEndedHammer({}),
      this.lotRepo.countMatching({}),
      this.lotRepo.countMatching({ status: "active", staffNow }),
      this.lotRepo.countMatching({ status: "draft", staffNow }),
      this.lotRepo.countMatching({
        status: "active",
        endingWithinHours: LOTS_ENDING_SOON_HOURS,
      }),
      this.lotRepo.countMatching({ status: "scheduled", staffNow }),
      this.lotRepo.countMatching({ status: "ended", staffNow }),
      this.lotRepo.countMatching({ status: "cancelled", staffNow }),
    ]);

    const needsAttentionCount = draftMissingPhotos + withdrawalsPending;
    const publishedCount = Math.max(0, lensAll - draftCount);

    return {
      liveCount,
      draftCount,
      endingSoonCount,
      needsAttentionCount,
      endedCount,
      publishedCount,
      totalHammerValue: hammer.total,
      lensCounts: {
        all: lensAll,
        draft: lensDraft,
        upcoming: lensUpcoming,
        live: lensLive,
        ended: lensEnded,
        withdrawn: lensWithdrawn,
        ending: lensEnding,
        attention: needsAttentionCount,
      },
    };
  }
}
