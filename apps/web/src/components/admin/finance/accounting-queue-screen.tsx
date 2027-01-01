"use client";

import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import {
  bookTodayAccountingDocumentAction,
  releaseAccountingDocumentAction,
  tryAgainAccountingDocumentAction,
} from "@/lib/actions/admin/admin-accounting";
import { accountingHref } from "@/lib/admin/finance/accounting-queue.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import {
  AccountingQueueList,
  type AccountingQueueListProps,
  type AccountingQueuePorts,
} from "@auction/staff-ui/finance";
import { useRouter } from "next/navigation";

const ACTIONS: AccountingQueuePorts["actions"] = {
  tryAgain: tryAgainAccountingDocumentAction,
  release: releaseAccountingDocumentAction,
  bookToday: bookTodayAccountingDocumentAction,
};

/** Bid admin's Finance › Accounting: the shared queue screen on Bid admin's routes and actions. */
export function AccountingQueueScreen(props: Omit<AccountingQueueListProps, "ports" | "listKey">) {
  const router = useRouter();
  const navigation = useStaffListNavigation();
  const stepUp = useAdminStepUp();
  return (
    <AccountingQueueList
      {...props}
      listKey="bid-admin.accounting"
      ports={{
        href: accountingHref,
        navigation,
        actions: ACTIONS,
        stepUp,
        notify,
        refresh: router.refresh,
      }}
    />
  );
}
