import { LONDON_TIME_ZONE, startOfMonth, startOfWeek } from "@auction/datetime";
import type { AdminUserMatchFilter, IAdminUserBrowseReader } from "@auction/persistence/interfaces";

type PeriodCounts = { week: number; month: number };

/** What the Bid admin overview's LAX Auctions strip reads. */
export type LaxAuctionsSummary =
  | { recordingStarted: false }
  | {
      recordingStarted: true;
      /** The day recording started: the "Recorded from" date on every screen. */
      recordedFrom: string;
      /** Monday 00:00 and the 1st 00:00 in London, as instants. Both periods run to now. */
      weekStart: string;
      monthStart: string;
      /** Accounts created during a LAX Auctions sign-in. */
      joined: PeriodCounts;
      /** Existing accounts that signed in to LAX Auctions for the first time. */
      existing: PeriodCounts;
    };

/**
 * The numbers behind the overview's LAX Auctions strip. Each count is the clients list's own
 * count for the filter its link opens, so a count always equals the rows behind it: merged,
 * deleted and staff accounts are left out the same way.
 */
export class LaxAuctionsSummaryQueryService {
  constructor(
    private readonly recordingFrom: Date | null,
    private readonly clients: Pick<IAdminUserBrowseReader, "count">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getSummary(): Promise<LaxAuctionsSummary> {
    const now = this.now();
    if (!this.recordingFrom || now < this.recordingFrom) return { recordingStarted: false };

    const weekStart = startOfWeek(now, LONDON_TIME_ZONE);
    const monthStart = startOfMonth(now, LONDON_TIME_ZONE);
    const joined = (from: Date): AdminUserMatchFilter => ({
      laxAuctions: "joined",
      createdFrom: from,
    });
    const existing = (from: Date): AdminUserMatchFilter => ({
      laxAuctions: "existing",
      laxFirstFrom: from,
    });

    const [joinedWeek, joinedMonth, existingWeek, existingMonth] = await Promise.all([
      this.clients.count(joined(weekStart)),
      this.clients.count(joined(monthStart)),
      this.clients.count(existing(weekStart)),
      this.clients.count(existing(monthStart)),
    ]);

    return {
      recordingStarted: true,
      recordedFrom: this.recordingFrom.toISOString(),
      weekStart: weekStart.toISOString(),
      monthStart: monthStart.toISOString(),
      joined: { week: joinedWeek, month: joinedMonth },
      existing: { week: existingWeek, month: existingMonth },
    };
  }
}
