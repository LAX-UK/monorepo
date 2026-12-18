/**
 * Which lots a visitor may enquire about, and how an enquiry names the lot. The rule is the one
 * the lot page uses to show **Enquire about this work**: the lot has ended without a sale, its
 * result is final, and its sale is public. Any other lot is not offered the action, so an
 * enquiry that names one is stored as a general enquiry.
 */

/** The sale statuses a visitor can see (the public sale statuses). */
const PUBLIC_SALE_STATUS_VALUES: readonly string[] = ["scheduled", "active", "ended"];

export type LotEnquiryEligibilityInput = {
  lotStatus: string;
  /** The lot has a winner or a buyer. */
  hasWinner: boolean;
  /** The winner did not pay and the lot is being offered on: no public result yet. */
  resultPending: boolean;
  lotDeleted: boolean;
  /** The lot belongs to a sale; a lot without one cannot be enquired about. */
  saleStatus: string | null;
  saleIsTest: boolean;
  saleDeleted: boolean;
};

/** True when the lot page shows Enquire for this lot: ended, not sold, in a public sale. */
export function lotAcceptsEnquiry(input: LotEnquiryEligibilityInput): boolean {
  if (input.lotDeleted || input.saleDeleted || input.saleIsTest) return false;
  if (input.saleStatus === null || !PUBLIC_SALE_STATUS_VALUES.includes(input.saleStatus)) {
    return false;
  }
  return input.lotStatus === "ended" && !input.hasWinner && !input.resultPending;
}

/** The lot as it was when the enquiry was sent; later edits to the lot never change it. */
export type LotEnquirySnapshot = {
  lotNumber: number | null;
  title: string;
  artistName: string | null;
  saleTitle: string;
  saleId: string;
  estimateLowMinor: number | null;
  estimateHighMinor: number | null;
  estimateCurrency: string | null;
  /** The lot's first picture, as stored. */
  picturePath: string | null;
};

/** "Lot 12, Title", or the title alone when the lot has no number. */
export function lotEnquiryWorkLabel(snapshot: Pick<LotEnquirySnapshot, "lotNumber" | "title">) {
  return snapshot.lotNumber === null
    ? snapshot.title
    : `Lot ${snapshot.lotNumber}, ${snapshot.title}`;
}

/** The subject staff read in the list: `Lot 12 · Title`. */
export function lotEnquirySubject(snapshot: Pick<LotEnquirySnapshot, "lotNumber" | "title">) {
  return snapshot.lotNumber === null
    ? snapshot.title
    : `Lot ${snapshot.lotNumber} · ${snapshot.title}`;
}

/** The lot as it is now, read live; the enquiry's snapshot never changes. */
export type LotEnquiryLiveState = {
  status: string;
  /** The lot has a winner or a buyer. */
  hasWinner: boolean;
  /** When the lot closed: its extended close if a late bid moved it, else its end time. */
  closedAt: Date | null;
};

/** The "Now" line on the staff enquiry page. */
export type LotEnquiryNow =
  | { kind: "not_sold" }
  | { kind: "sold"; on: string | null }
  | { kind: "withdrawn" }
  | { kind: "offered_again" }
  | { kind: "deleted" };

/**
 * Where the lot stands now. No live state means the lot is gone (deleted, or its row cleared).
 * A lot that went back into a sale after its result fell through is "offered again".
 */
export function lotEnquiryNow(live: LotEnquiryLiveState | null): LotEnquiryNow {
  if (live === null) return { kind: "deleted" };
  if (live.status === "cancelled") return { kind: "withdrawn" };
  if (live.status === "voided") return { kind: "not_sold" };
  if (live.hasWinner) return { kind: "sold", on: live.closedAt?.toISOString() ?? null };
  if (live.status === "ended" || live.status === "voided") return { kind: "not_sold" };
  return { kind: "offered_again" };
}

/**
 * A decimal amount in major units ("2000", "2000.50") as minor units (200000, 200050), or null
 * when it is not a plain non-negative amount with at most two decimals.
 */
export function majorToMinorUnits(amount: string | null | undefined): number | null {
  if (amount === null || amount === undefined) return null;
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
}
