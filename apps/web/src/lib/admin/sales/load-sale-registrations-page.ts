import "server-only";

import { loadAdminSaleDetail, loadAdminSaleRegistrations } from "@/lib/admin/load-sale-detail";
import { isSaleLiveish } from "@/lib/admin/sales/sale-detail-helpers";
import { staffSaleStateOf } from "@/lib/admin/sales/sale-staff-state-of";
import { getAdminExpectedGuests } from "@/lib/data/http/admin-expected-guests.server";
import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import type { Sale } from "@auction/types";
import { isSaleroomDeliveryMode, toRequiredIsoString } from "@auction/validators";

export type SaleRegistrationsPageModel = {
  saleId: string;
  sale: Sale;
  liveish: boolean;
  /** ATG runs the sale: bidders register and bid on LAX Auctions, so LAX holds none of them. */
  runsOnAtg: boolean;
  rows: AdminSaleRegistrationRow[];
  fetchError: string | null;
  saleCurrency: string;
  expectedGuests: Awaited<ReturnType<typeof getAdminExpectedGuests>> | null;
};

/** Data/composition boundary for `/admin/sales/[id]/registrations`. */
export async function loadAdminSaleRegistrationsPage(
  saleId: string,
): Promise<SaleRegistrationsPageModel> {
  const bundle = await loadAdminSaleDetail(saleId);
  const liveish = isSaleLiveish(bundle.sale);
  const runsOnAtg =
    staffSaleStateOf(
      bundle.staff,
      {
        status: bundle.sale.status,
        startTimeIso: toRequiredIsoString(bundle.sale.startTime),
        endTimeIso: bundle.sale.endTime ? toRequiredIsoString(bundle.sale.endTime) : null,
      },
      new Date(),
    ).state.runsOn === "atg";

  const registrationsResult =
    liveish && !runsOnAtg
      ? await loadAdminSaleRegistrations(saleId)
          .then((rows) => ({ rows, error: null as string | null }))
          .catch((err) => ({
            rows: [] as AdminSaleRegistrationRow[],
            error: err instanceof Error ? err.message : "Failed to load registrations.",
          }))
      : { rows: [] as AdminSaleRegistrationRow[], error: null as string | null };

  const expectedGuests =
    liveish && isSaleroomDeliveryMode(bundle.sale.deliveryMode)
      ? await getAdminExpectedGuests(saleId).catch(() => null)
      : null;

  return {
    saleId,
    sale: bundle.sale,
    liveish,
    runsOnAtg,
    rows: registrationsResult.rows,
    fetchError: registrationsResult.error,
    saleCurrency: bundle.lots[0]?.marketingDetails?.estimate?.currency ?? "GBP",
    expectedGuests,
  };
}
