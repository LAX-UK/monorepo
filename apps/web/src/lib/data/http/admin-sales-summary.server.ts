import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";

export type AdminSalesLensCounts = {
  all: number;
  drafts: number;
  upcoming: number;
  live: number;
  ended: number;
  cancelled: number;
};

/** Why the drafts that need setting up do, so the list can say what is missing. */
export type AdminDraftSetupReasons = {
  /** Of the drafts that need setting up, those with no lots. */
  noLotsCount: number;
  /** Of the drafts that need setting up, those onsite with no venue. */
  noVenueCount: number;
  /** The one draft that needs setting up, when exactly one does; otherwise null. */
  saleId: string | null;
};

export type AdminSalesListSummary = {
  /** Live sales, test sales and private-test ATG auctions left out. */
  activeCount: number;
  /** Of `activeCount`, the sales that run on ATG. */
  atgActiveCount: number;
  upcomingCount: number;
  atgUpcomingCount: number;
  /** Drafts, never a sale ATG owns. */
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
  /** When the next sale starts, as an ISO time; null when none, or from an API that predates it. */
  nextSaleStartsAt?: string | null;
  lensCounts: AdminSalesLensCounts;
};

/** The sales summary; throws when it cannot be read, so the list can say so instead of showing zeros. */
export async function getAdminSalesListSummary(): Promise<AdminSalesListSummary> {
  const res = await authedServerFetch("/admin/kpi/sales-summary");
  if (!res.ok) throw new Error(`Failed to load sales summary: ${res.status}`);
  const body = (await res.json()) as { data?: AdminSalesListSummary };
  const data = body.data;
  if (!data) throw new Error("Missing sales summary payload");
  return data;
}
