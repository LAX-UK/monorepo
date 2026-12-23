import type { AdminTableMoneyDisplay } from "@/lib/admin/format-admin-table-money";
import { formatAdminTableMoney } from "@/lib/admin/format-admin-table-money";
import type { PaymentStatus } from "@auction/types";

export type AdminPaymentTableRow = {
  id: string;
  lotId: string;
  lotTitle: string;
  /** The lot's number in its sale, when it has one. */
  lotNumber?: number | null;
  /** The sale the lot was sold in, when it has one. */
  saleTitle?: string | null;
  buyerId: string;
  buyerLabel?: string | null;
  sellerId: string;
  amount: string;
  amountDisplay: AdminTableMoneyDisplay;
  platformFee: string;
  status: PaymentStatus;
  fulfilmentStatus: string | null;
  xeroInvoiceNumber: string | null;
  xeroOnlineInvoiceUrl: string | null;
  xeroSyncStatus: "pending_sync" | "synced" | "error" | null;
  xeroLastError: string | null;
  /** When the payment was created, ISO; null when the API sent no valid date. */
  createdAt: string | null;
  /** Paid by bank transfer, so a bank refund can apply; false for a card payment. */
  bankTransfer?: boolean;
};

export function buildAdminPaymentAmountDisplay(amount: string): AdminTableMoneyDisplay {
  return formatAdminTableMoney(amount);
}
