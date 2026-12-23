/**
 * What the Bid admin home reads. Every method returns plain integers: amounts in whole pence,
 * days in tenths. Day and hour buckets are London calendar days and hours (GMT or BST), so a day
 * is 23 or 25 hours long when the clocks change, and a bucket key is the London date.
 */

/** A half-open span of instants: `start` is included, `end` is not. */
export type HomeMetricsRange = { start: Date; end: Date };

export type HomeMetricsGrain = "day" | "hour";

/** What a bucketed query counts or adds up. */
export type HomeFlowKind =
  /** Lots that closed (ended), by their end time. Includes closed ATG lots, by their ATG result date. */
  | "lots_closed"
  /** Lots that closed; the amount is the bids each one drew, for bids per lot. LAX lots only: ATG has no LAX bids. */
  | "lots_closed_bids"
  /** Lots that closed with a winner; the amount is the hammer price in pence. Includes sold ATG lots. */
  | "lots_sold"
  /** Lots whose closing time falls in the range, whatever happened to them. */
  | "lots_ending"
  | "bids"
  /** Each bidder once, at their first bid in the range. */
  | "bidders_first_seen"
  /** Sale registrations asked for. */
  | "registrations"
  /** Sale registrations approved, by the day they were decided. */
  | "registrations_approved"
  /** Each bidder once, at their first approval in the range. */
  | "bidders_approved"
  /** Telephone bidding bookings (not cancelled) for sales closing in the range. */
  | "telephone_bookings"
  /** Absentee bids (not cancelled or voided) on lots closing in the range. */
  | "absentee_bids"
  /** Money given back to buyers, by when it was refunded; the amount is in pence. */
  | "refunds"
  /** Consignments decided; the amount is days from receipt to the decision, in tenths. */
  | "consignments_decided"
  /** Replies staff sent to enquiries. */
  | "enquiries_answered"
  /** Lots handed over and delivered; the amount is days from the sale closing, in tenths. */
  | "delivered"
  /** Sales that closed, by their end time. Includes closed ATG sales. */
  | "sales_closed"
  /** Invoices raised; the amount is the invoice total in pence. */
  | "invoiced"
  /** Cash taken from buyers, by when the payment cleared; the amount is in pence. */
  | "cash_in"
  /** Payouts sent to sellers; the amount is in pence. */
  | "cash_out"
  | "consignments_received"
  /** Lots handed over (`collected_at`); the amount is days from payment to dispatch, in tenths. */
  | "dispatched"
  | "collections_booked"
  /** Collections at the desk by slot, booked, done or missed (not cancelled). */
  | "collections"
  | "cases_opened"
  /** Compliance cases decided; the amount is days from opening to the decision, in tenths. */
  | "cases_closed";

export type HomeFlowRow = {
  /** "YYYY-MM-DD" (London day) or "YYYY-MM-DDTHH" (London hour). */
  bucket: string;
  n: number;
  /** How many of those had an amount (the days measures leave out rows with no payment date). */
  m: number;
  /** The summed amount (pence or tenths of a day), 0 where the kind has none. */
  total: number;
};

/** A thing that is open from `start` until `end` (null while it is still open). */
export type HomeIntervalKind =
  /** Invoices raised and not yet paid; the amount is the total in pence. */
  | "unpaid_invoices"
  /** Payouts owed to sellers (positive net only; clawbacks excluded), created and not yet paid out; the amount is the net in pence. */
  | "payouts_due"
  /** Fulfilments paid and not yet dispatched, from the day the payment cleared. */
  | "to_dispatch"
  /** Screening and source-of-funds cases from opening to a decision. */
  | "open_cases"
  /** Source-of-funds cases from opening to a decision. */
  | "source_of_funds_open"
  /** Watchlist screening matches awaiting review, from opening to a decision. */
  | "aml_matches"
  /** Consignments received and not yet reviewed. */
  | "consignments_in_review";

export type HomeInterval = { start: Date; end: Date | null; amount: number };

export type HomeSaleRow = {
  id: string;
  title: string;
  department: string | null;
  endedAt: Date;
  /** Where the sale ran: `atg` sales are read from the ATG link tables, not from LAX lots. */
  platform: "lax" | "atg";
};

export type HomeSaleResult = {
  saleId: string;
  closedLots: number;
  soldLots: number;
  hammerPence: number;
  bids: number;
  /**
   * The closed lots whose bids LAX holds (not ATG's): the divisor for bids per lot. 0 for an ATG
   * sale, so the ratio is unknown rather than 0.
   */
  bidLots: number;
};

export type HomeDepartmentResult = {
  /** The department slug, or null for lots outside the registry. */
  department: string | null;
  closedLots: number;
  soldLots: number;
  bids: number;
  /** The closed lots whose bids LAX holds: the divisor for bids per lot (ATG lots are not in it). */
  bidLots: number;
};

export type HomePipeline = {
  invoicedPence: number;
  paidPence: number;
  owedPence: number;
  paidOutPence: number;
  failedPence: number;
  /** Sales that closed in the range on LAX, and on ATG (which LAX does not invoice). */
  laxSalesClosed: number;
  atgSalesClosed: number;
};

export type HomeConsignmentFunnel = {
  received: number;
  reviewed: number;
  accepted: number;
  converted: number;
};

export type HomeClosingSlot = { startsAt: Date; lots: number; bids: number };

export interface IAdminHomeMetricsReader {
  /** Counts and sums per bucket. `department` narrows the lot, sale and consignment kinds. */
  flow(input: {
    kind: HomeFlowKind;
    range: HomeMetricsRange;
    grain: HomeMetricsGrain;
    department: string | null;
    /** Registrations only: one sale's registrations. */
    saleId?: string | undefined;
  }): Promise<HomeFlowRow[]>;

  /** Intervals that overlap `[from, to]`, for balances at a point in time. */
  intervals(input: {
    kind: HomeIntervalKind;
    from: Date;
    to: Date;
    department: string | null;
  }): Promise<HomeInterval[]>;

  /** The most recent closed sales, latest first. */
  closedSales(input: {
    department: string | null;
    departments: readonly string[];
    limit: number;
  }): Promise<HomeSaleRow[]>;

  /** The latest `perDepartment` closed sales of each department, latest first. */
  closedSalesPerDepartment(input: {
    departments: readonly string[];
    perDepartment: number;
  }): Promise<HomeSaleRow[]>;

  lotResultsBySale(saleIds: readonly string[]): Promise<HomeSaleResult[]>;

  /** Closed lots, sold lots and bids per department for lots that closed in the range. */
  departmentResults(input: {
    range: HomeMetricsRange;
    departments: readonly string[];
  }): Promise<HomeDepartmentResult[]>;

  /** The same, for the lots of the given sales. */
  departmentResultsForSales(input: {
    saleIds: readonly string[];
    departments: readonly string[];
  }): Promise<HomeDepartmentResult[]>;

  /** How many ATG sales closed in the range (all departments, or one), for "Includes ATG sales". */
  atgSalesClosed(input: { range: HomeMetricsRange; department: string | null }): Promise<number>;

  /** The money pipeline over invoices raised and payouts created in the range. */
  pipeline(range: HomeMetricsRange): Promise<HomePipeline>;

  consignmentFunnel(input: {
    range: HomeMetricsRange;
    department: string | null;
  }): Promise<HomeConsignmentFunnel>;

  /** Bids so far on the lots closing in each 15 minutes of the range. */
  closingSlots(range: HomeMetricsRange): Promise<HomeClosingSlot[]>;
}
