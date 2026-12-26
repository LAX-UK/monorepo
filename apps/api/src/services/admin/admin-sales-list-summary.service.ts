import { type StaffSaleBucket, addMoneyStrings } from "@auction/domain";
import type {
  IAtgHammerReader,
  ILotRepository,
  ISaleRepository,
  ListSalesFilter,
} from "@auction/persistence/interfaces";

export type AdminSalesLensCounts = {
  all: number;
  drafts: number;
  upcoming: number;
  live: number;
  ended: number;
  cancelled: number;
};

/** Why the drafts that need setting up do, so the Sales list can say what is missing. */
export type AdminDraftSetupReasons = {
  /** Of the drafts that need setting up, those with no lots. */
  noLotsCount: number;
  /** Of the drafts that need setting up, those onsite with no venue. */
  noVenueCount: number;
  /** The one draft that needs setting up, when exactly one does; otherwise null. */
  saleId: string | null;
};

export type AdminSalesListSummary = {
  /** Live sales (the Live bucket), test sales and private-test auctions left out. */
  activeCount: number;
  /** Of `activeCount`, the sales that run on ATG. */
  atgActiveCount: number;
  upcomingCount: number;
  atgUpcomingCount: number;
  /** Drafts (the Draft bucket: never a sale ATG owns). */
  draftCount: number;
  /** Of `draftCount`, the drafts that still need setting up. */
  draftNeedsSetupCount: number;
  draftSetup: AdminDraftSetupReasons;
  completedCount: number;
  avgLotsPerSale: number;
  /** Hammer of the last 12 months, LAX and ATG together, as a decimal string. */
  totalHammerValue: string;
  /** Of `totalHammerValue`, the hammer of ATG auctions closed in the period. */
  atgHammerValue: string;
  /** When the next sale starts (the earliest Upcoming sale, test sales left out), as an ISO time; null when none. */
  nextSaleStartsAt: string | null;
  lensCounts: AdminSalesLensCounts;
};

type CountFilter = Omit<ListSalesFilter, "limit" | "offset" | "sort">;

/** The sales summary behind the Sales list: its cards and its tab counts. */
export class AdminSalesListSummaryService {
  constructor(
    private readonly saleRepo: ISaleRepository,
    private readonly lotRepo: ILotRepository,
    private readonly atgHammer: IAtgHammerReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getSummary(): Promise<AdminSalesListSummary> {
    const now = this.now();
    const since = new Date(now);
    since.setUTCFullYear(since.getUTCFullYear() - 1);
    const inBucket = (bucket: StaffSaleBucket): CountFilter => ({ staffState: { bucket, now } });
    // The cards leave out test sales and private-test ATG auctions; the tabs list them.
    const forCards = (bucket: StaffSaleBucket): CountFilter => ({
      ...inBucket(bucket),
      excludeTestSales: true,
      excludeAtgPrivateTest: true,
    });
    const [
      activeCount,
      atgActiveCount,
      upcomingCount,
      atgUpcomingCount,
      draftCount,
      draftNeedsSetupCount,
      draftNoLotsCount,
      draftNoVenueCount,
      completedCount,
      avgLotsPerSale,
      lax,
      atgHammerValue,
      lensAll,
      lensDrafts,
      lensUpcoming,
      lensLive,
      lensEnded,
      lensCancelled,
    ] = await Promise.all([
      this.saleRepo.countMatching(forCards("live")),
      this.saleRepo.countMatching({ ...forCards("live"), atgOwned: true }),
      this.saleRepo.countMatching(forCards("upcoming")),
      this.saleRepo.countMatching({ ...forCards("upcoming"), atgOwned: true }),
      this.saleRepo.countMatching(forCards("draft")),
      this.saleRepo.countMatching({ ...forCards("draft"), needsSetup: true }),
      this.saleRepo.countMatching({
        ...forCards("draft"),
        needsSetup: true,
        needsSetupReason: "no_lots",
      }),
      this.saleRepo.countMatching({
        ...forCards("draft"),
        needsSetup: true,
        needsSetupReason: "no_venue",
      }),
      this.saleRepo.countMatching({ ...inBucket("ended"), settlementStatus: "settled" }),
      this.saleRepo.avgLotsPerSale(),
      this.lotRepo.sumEndedHammer({ endedSince: since, excludeTestSales: true }),
      this.atgHammer.sumClosedHammer(since),
      this.saleRepo.countMatching({}),
      this.saleRepo.countMatching(inBucket("draft")),
      this.saleRepo.countMatching(inBucket("upcoming")),
      this.saleRepo.countMatching(inBucket("live")),
      this.saleRepo.countMatching(inBucket("ended")),
      this.saleRepo.countMatching(inBucket("cancelled")),
    ]);

    // With one draft to set up, the banner links straight to its setup.
    const [onlySetupSale] =
      draftNeedsSetupCount === 1
        ? await this.saleRepo.list({
            ...forCards("draft"),
            needsSetup: true,
            limit: 1,
            offset: 0,
          })
        : [];

    // The Live tab's empty state says when the next sale starts.
    const [nextSale] =
      upcomingCount > 0
        ? await this.saleRepo.list({
            ...forCards("upcoming"),
            sort: "startAsc",
            limit: 1,
            offset: 0,
          })
        : [];

    return {
      activeCount,
      atgActiveCount,
      upcomingCount,
      atgUpcomingCount,
      draftCount,
      draftNeedsSetupCount,
      draftSetup: {
        noLotsCount: draftNoLotsCount,
        noVenueCount: draftNoVenueCount,
        saleId: onlySetupSale?.id ?? null,
      },
      completedCount,
      avgLotsPerSale,
      nextSaleStartsAt: nextSale ? nextSale.startTime.toISOString() : null,
      totalHammerValue: addMoneyStrings(lax.total, atgHammerValue),
      atgHammerValue,
      lensCounts: {
        all: lensAll,
        drafts: lensDrafts,
        upcoming: lensUpcoming,
        live: lensLive,
        ended: lensEnded,
        cancelled: lensCancelled,
      },
    };
  }
}
