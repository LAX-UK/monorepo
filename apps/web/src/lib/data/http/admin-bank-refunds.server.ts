import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readData } from "@/lib/data/http/envelope";
import {
  type DirectBankRefundDetailDto,
  type DirectBankRefundDto,
  type DirectBankRefundStatusDto,
  directBankRefundDetailSchema,
  directBankRefundListSchema,
} from "@auction/validators";

/** The bank refunds in one state, newest first; throws when the API cannot be read. */
export async function getBankRefunds(
  status: DirectBankRefundStatusDto,
): Promise<DirectBankRefundDto[]> {
  const res = await authedServerFetch(
    `/admin/finance/bank-refunds?status=${encodeURIComponent(status)}`,
  );
  const list = await readData(res, directBankRefundListSchema, {
    context: "GET /admin/finance/bank-refunds",
  });
  return list.refunds;
}

/** One bank refund with its audit trail; null when it does not exist. */
export async function getBankRefund(id: string): Promise<DirectBankRefundDetailDto | null> {
  const res = await authedServerFetch(`/admin/finance/bank-refunds/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  return readData(res, directBankRefundDetailSchema, {
    context: "GET /admin/finance/bank-refunds/:id",
  });
}
