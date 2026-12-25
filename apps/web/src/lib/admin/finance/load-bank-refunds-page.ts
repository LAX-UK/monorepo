import "server-only";

import {
  type BankRefundsSearch,
  activeBankRefundStatus,
} from "@/lib/admin/finance/bank-refunds.vm";
import { getBankRefunds } from "@/lib/data/http/admin-bank-refunds.server";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { DIRECT_BANK_REFUND_ACCESS } from "@/lib/navigation/staff-nav-access";
import { type UserRole, userHasAccessTo } from "@auction/types";
import type { DirectBankRefundDto, DirectBankRefundStatusDto } from "@auction/validators";

/** Shown in place of the rows; the raw failure stays in the server logs. */
const LOAD_ERROR = "We could not load the bank refunds. Try again in a moment.";

export type AdminBankRefundsPage = {
  search: Record<string, string>;
  status: DirectBankRefundStatusDto;
  refunds: DirectBankRefundDto[];
  /** Finance write access: without it the page is view only. */
  canAct: boolean;
  loadError: string | null;
};

export async function loadAdminBankRefundsPage(
  sp: BankRefundsSearch,
): Promise<AdminBankRefundsPage> {
  const search = Object.fromEntries(
    Object.entries(sp).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
  const status = activeBankRefundStatus(search);
  const user = await getServerSessionUser();
  const canAct = user
    ? userHasAccessTo(user.role as UserRole, user.staffRoles, DIRECT_BANK_REFUND_ACCESS)
    : false;
  try {
    return { search, status, refunds: await getBankRefunds(status), canAct, loadError: null };
  } catch (error) {
    console.error("[loadAdminBankRefundsPage] Failed to load bank refunds:", error);
    return { search, status, refunds: [], canAct, loadError: LOAD_ERROR };
  }
}
