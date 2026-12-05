import { type StaffSaleBucket, addMoneyStrings } from "@auction/domain";
import type {
  IAtgHammerReader,
  ILotRepository,
  ISaleRepository,
  ListSalesFilter,
} from "@auction/persistence/interfaces";

export type AdminSalesLensCounts = {
  all: number;
  upcoming: number;
  live: number;
  closed: number;
  settled: number;
  setup: number;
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
  completedCount: number;
  avgLotsPerSale: number;
  /** Hammer of the last 12 months, LAX and ATG together, as a decimal string. */
  totalHammerValue: string;
  /** Of `totalHammerValue`, the hammer of ATG auctions closed in the period. */
  atgHammerValue: string;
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
      completedCount,
      avgLotsPerSale,
      lax,
      atgHammerValue,
      lensAll,
      lensUpcoming,
      lensLive,
      lensClosed,
      lensSettled,
      lensSetup,
    ] = await Promise.all([
      this.saleRepo.countMatching(forCards("live")),
      this.saleRepo.countMatching({ ...forCards("live"), atgOwned: true }),
      this.saleRepo.countMatching(forCards("upcoming")),
      this.saleRepo.countMatching({ ...forCards("upcoming"), atgOwned: true }),
      this.saleRepo.countMatching(forCards("draft")),
      this.saleRepo.countMatching({ ...forCards("draft"), needsSetup: true }),
      this.saleRepo.countMatching({ ...inBucket("ended"), settlementStatus: "settled" }),
      this.saleRepo.avgLotsPerSale(),
      this.lotRepo.sumEndedHammer({ endedSince: since, excludeTestSales: true }),
      this.atgHammer.sumClosedHammer(since),
      this.saleRepo.countMatching({}),
      this.saleRepo.countMatching(inBucket("upcoming")),
      this.saleRepo.countMatching(inBucket("live")),
      this.saleRepo.countMatching({ ...inBucket("ended"), settlementStatus: "unsettled" }),
      this.saleRepo.countMatching({ ...inBucket("ended"), settlementStatus: "settled" }),
      this.saleRepo.countMatching({ needsSetup: true }),
    ]);

    return {
      activeCount,
      atgActiveCount,
      upcomingCount,
      atgUpcomingCount,
      draftCount,
      draftNeedsSetupCount,
      completedCount,
      avgLotsPerSale,
      totalHammerValue: addMoneyStrings(lax.total, atgHammerValue),
      atgHammerValue,
      lensCounts: {
        all: lensAll,
        upcoming: lensUpcoming,
        live: lensLive,
        closed: lensClosed,
        settled: lensSettled,
        setup: lensSetup,
      },
    };
  }
}
