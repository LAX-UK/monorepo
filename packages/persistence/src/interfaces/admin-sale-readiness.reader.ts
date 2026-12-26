import type { StaffSaleBucket } from "@auction/domain";

export type AdminSaleReadinessSourceRow = {
  saleId: string;
  title: string;
  status: string;
  /** The group the sale counts in for staff (`saleStaffState`): a sale ATG owns reads Upcoming or Live. */
  staffBucket: StaffSaleBucket;
  /** ATG owns the sale: its auction is published there, or closed with lots sold. */
  atgOwned: boolean;
  deliveryMode: string;
  startTime: Date | null;
  endTime: Date | null;
  /** The sale's department slug; null when none of its categories is a department. */
  department: string | null;
  /** The first cover picture's storage key, resolved to a URL by the caller. */
  coverKey: string | null;
  lotsTotal: number;
  lotsPublished: number;
  lotsDraft: number;
  lotsMissingPhotos: number;
  lotsMissingEstimates: number;
  /** Lots whose high estimate is above a tenth of their effective bid ceiling. */
  lotsEstimateAboveCeiling: number;
  pendingRegistrations: number;
  pendingTelephoneBookings: number;
  sessionStatus: string | null;
};

/** How many of the listed sales a department has; a null department is a sale with none. */
export type AdminSaleDepartmentCount = { department: string | null; count: number };

/**
 * The listed sales counted: by department, and how many are live (a timed or ATG sale counts
 * without a saleroom session; a test sale never does). The same sales the rows come from.
 */
export type AdminListedSaleCounts = { departments: AdminSaleDepartmentCount[]; live: number };

export interface IAdminSaleReadinessReader {
  /** Live sales first, then coming-up and draft, soonest first; with `department`, only that one's. */
  listUpcomingAndLiveSales(
    limit: number,
    department?: string,
  ): Promise<AdminSaleReadinessSourceRow[]>;
  /** The same sales counted by department and live, however many there are. */
  countListedSales(): Promise<AdminListedSaleCounts>;
}
