/**
 * What is scheduled on one London day, for the Bid admin home's timeline. Every method takes the
 * span of the day (London midnight to the next) so nothing here reads the server's own zone.
 */

export type HomeTodaySpan = { start: Date; end: Date };

/** A sale (not a test, not deleted, live or upcoming) with something happening in the span. */
export type HomeTodaySaleRow = {
  saleId: string;
  title: string;
  /** Department slug, or null when none of the sale's categories is a department. */
  department: string | null;
  startTime: Date;
  endTime: Date;
  /** When its first lot closes; null when no lot of the sale has a closing time in the span. */
  firstLotClosesAt: Date | null;
  /** The sale is live as staff see it (`saleStaffState`). */
  live: boolean;
  /** Telephone bookings that are not cancelled. */
  telephoneBookings: number;
};

/** Collection visits booked into one slot of one place. */
export type HomeTodayCollectionRow = {
  venueId: string;
  venueName: string;
  slotStart: Date;
  bookings: number;
};

/** A card dispute whose respond-by time falls in the span and is still open. */
export type HomeTodayDisputeRow = {
  id: string;
  dueBy: Date;
};

export interface IAdminHomeTodayReader {
  sales(span: HomeTodaySpan, now: Date): Promise<HomeTodaySaleRow[]>;
  collections(span: HomeTodaySpan): Promise<HomeTodayCollectionRow[]>;
  disputesDue(span: HomeTodaySpan): Promise<HomeTodayDisputeRow[]>;
}
