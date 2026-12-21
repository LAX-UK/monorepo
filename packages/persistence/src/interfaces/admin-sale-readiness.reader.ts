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
  pendingRegistrations: number;
  pendingTelephoneBookings: number;
  sessionStatus: string | null;
};

/** How many of the listed sales a department has; a null department is a sale with none. */
export type AdminSaleDepartmentCount = { department: string | null; count: number };

export interface IAdminSaleReadinessReader {
  /** Live and coming-up (and draft) sales, soonest first; with `department`, only that one's. */
  listUpcomingAndLiveSales(
    limit: number,
    department?: string,
  ): Promise<AdminSaleReadinessSourceRow[]>;
  /** The same sales counted by department, however many there are. */
  countUpcomingAndLiveByDepartment(): Promise<AdminSaleDepartmentCount[]>;
}
