import "server-only";

import { getBankRefund } from "@/lib/data/http/admin-bank-refunds.server";
import type { DirectBankRefundDetailDto } from "@auction/validators";

/** One bank refund with its audit trail for its record page; null when it does not exist. */
export async function loadAdminBankRefundPage(
  id: string,
): Promise<DirectBankRefundDetailDto | null> {
  return getBankRefund(id);
}
