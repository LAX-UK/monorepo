import {
  LONDON_TIME_ZONE,
  dayKey,
  londonDayStart,
  startOfMonth,
  startOfWeek,
} from "@auction/datetime";
import type { AdminUserMatchFilter, IAdminUserBrowseReader } from "@auction/persistence/interfaces";

type PeriodCounts = { week: number; month: number };

/** What the Bid admin overview's LAX Auctions strip reads. */
export type LaxAuctionsSummary =
  | { recordingStarted: false }
  | {
      recordingStarted: true;
      /** The day recording started: the "Recorded from" date on every screen. */
      recordedFrom: string;
      /**
       * The London calendar dates (YYYY-MM-DD) of this week's Monday and this month's 1st. Both
       * periods run to now. The counts and the links' "from" dates both come from these values,
       * read through the list's own date mapping, so a count equals the rows its link opens.
       */
      weekStart: string;
      monthStart: string;
      /** Accounts created during a LAX Auctions sign-in. */
      joined: PeriodCounts;
      /** Existing accounts that signed in to LAX Auctions for the first time. */
      existing: PeriodCounts;
    };

/** The light read: whether recording has started and from when, with no counts. */
export type LaxAuctionsRecording =
  | { recordingStarted: false }
  | { recordingStarted: true; recordedFrom: string };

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

  /** Whether recording has started, from config alone: no count is run. */
  getRecording(): LaxAuctionsRecording {
    if (!this.recordingFrom || this.now() < this.recordingFrom) return { recordingStarted: false };
    return { recordingStarted: true, recordedFrom: this.recordingFrom.toISOString() };
  }

  async getSummary(): Promise<LaxAuctionsSummary> {
    const now = this.now();
    if (!this.recordingFrom || now < this.recordingFrom) return { recordingStarted: false };

    const weekStart = dayKey(startOfWeek(now, LONDON_TIME_ZONE), LONDON_TIME_ZONE);
    const monthStart = dayKey(startOfMonth(now, LONDON_TIME_ZONE), LONDON_TIME_ZONE);
    // The same date strings the links carry, read the way the list reads them (londonDayStart: London midnight of that day).
    // The Clients list always sends role "client", so the counts do too: a joined-via account
    // later given a staff role is in neither the count nor the list a link opens.
    const joined = (from: string): AdminUserMatchFilter => ({
      role: "client",
      laxAuctions: "joined",
      createdFrom: londonDayStart(from),
    });
    const existing = (from: string): AdminUserMatchFilter => ({
      role: "client",
      laxAuctions: "existing",
      laxFirstFrom: londonDayStart(from),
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
      weekStart,
      monthStart,
      joined: { week: joinedWeek, month: joinedMonth },
      existing: { week: existingWeek, month: existingMonth },
    };
  }
}
