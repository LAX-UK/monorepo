import type { LotEnquirySnapshot } from "@auction/domain";

/** A lot a visitor may enquire about, as it is now: the snapshot to store and where it routes. */
export type EnquirableLot = {
  lotId: string;
  snapshot: LotEnquirySnapshot;
  /** The public Sell department of the lot's sale; null when the sale has none. */
  departmentSlug: string | null;
};

/** Loads the lot a lot enquiry names, on the server, never from what the client sent. */
export interface IEnquirableLotReader {
  /**
   * The lot, only when its page shows Enquire today: ended, not sold, with a final result, in a
   * public sale. Any other lot, and an id that is no lot, is null.
   */
  findEnquirable(lotId: string): Promise<EnquirableLot | null>;
}
